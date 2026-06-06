import { randomUUID } from 'crypto';
import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import type {
  BackendPort,
  BackendRequest,
  BackendResponse,
  RouteHandler,
  CallableContext,
  CallableHandler,
  ScheduledHandler,
  HttpMethod,
} from '@vue-firebase-express/shared';
import { ApiError, logger } from '@vue-firebase-express/shared';

export interface ErrorContext {
  callable?: string;
  route?: string;
  uid?: string;
  requestId?: string;
}

export interface ExpressAdapterOptions {
  cors?: Parameters<typeof cors>[0];
  /** Called on every unhandled error. Wire up Sentry or any error reporter here. */
  onError?: (error: Error, context: ErrorContext) => void;
  /**
   * Verifies a Firebase ID token from the Authorization header.
   * Inject admin.auth().verifyIdToken in your index.ts.
   *
   * Example:
   *   const adapter = new ExpressAdapter({
   *     verifyToken: (token) => admin.auth().verifyIdToken(token),
   *   });
   */
  verifyToken?: (token: string) => Promise<{ uid: string; [key: string]: unknown }>;
}

export class ExpressAdapter implements BackendPort {
  private readonly app: Express;
  private readonly options: ExpressAdapterOptions;

  constructor(options: ExpressAdapterOptions = {}) {
    this.options = options;
    this.app = express();

    // Security headers
    this.app.use((_req: Request, res: Response, next: NextFunction) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
      res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      next();
    });

    this.app.use(cors(options.cors));
    this.app.use(express.json({ limit: '1mb' }));

    // Request ID
    this.app.use((req: Request, res: Response, next: NextFunction) => {
      const requestId = (req.headers['x-request-id'] as string) ?? randomUUID();
      req.headers['x-request-id'] = requestId;
      res.setHeader('x-request-id', requestId);
      next();
    });
  }

  registerRoute(method: HttpMethod, path: string, handler: RouteHandler): void {
    this.app[method.toLowerCase() as Lowercase<HttpMethod>](
      path,
      async (req: Request, res: Response) => {
        const requestId = req.headers['x-request-id'] as string;
        const backendReq: BackendRequest = {
          body: req.body,
          params: req.params as Record<string, string>,
          query: req.query as Record<string, string>,
          headers: req.headers as Record<string, string | string[]>,
        };
        const backendRes: BackendResponse = {
          status: (code: number) => { res.status(code); return backendRes; },
          json:   (data: unknown) => res.json(data),
          send:   (data: string)  => res.send(data),
        };
        try {
          await handler(backendReq, backendRes);
        } catch (err) {
          const error = err instanceof Error ? err : new Error(String(err));
          logger.error(`[route:${path}] unhandled error`, { requestId, message: error.message });
          this.options.onError?.(error, { route: path, requestId });
          res.status(500).json({ error: 'Internal server error' });
        }
      },
    );
  }

  registerCallable<TData = unknown, TResult = unknown>(
    name: string,
    handler: CallableHandler<TData, TResult>,
  ): void {
    this.app.post(`/__callable/${name}`, async (req: Request, res: Response) => {
      const requestId = req.headers['x-request-id'] as string;
      const body = req.body as { data: TData };

      const ctx: CallableContext = { auth: undefined, requestId };
      const authHeader = (req.headers['authorization'] as string) ?? '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

      if (token && this.options.verifyToken) {
        try {
          const decoded = await this.options.verifyToken(token);
          ctx.auth = { uid: decoded.uid, token: decoded };
        } catch {
          // Invalid token — requireAuth() in the handler will throw ApiError(401)
        }
      }

      try {
        const result = await handler(body.data, ctx);
        res.json({ result });
      } catch (err: unknown) {
        if (err instanceof ApiError) {
          res.status(err.code).json({ error: err.toResponse() });
        } else {
          const error = err instanceof Error ? err : new Error(String(err));
          logger.error(`[callable:${name}] unhandled error`, { requestId, uid: ctx.auth?.uid, message: error.message });
          this.options.onError?.(error, { callable: name, uid: ctx.auth?.uid, requestId });
          res.status(500).json({ error: { code: 500, message: 'Internal server error' } });
        }
      }
    });
  }

  registerScheduled(name: string, schedule: string, handler: ScheduledHandler): void {
    logger.warn(`[ExpressAdapter] "${name}" scheduled as "${schedule}". Expose via GET /__scheduled/${name}.`);
    this.app.get(`/__scheduled/${name}`, async (req: Request, res: Response) => {
      const requestId = req.headers['x-request-id'] as string;
      logger.info(`[scheduled:${name}] triggered`, { requestId });
      try {
        await handler({ scheduleTime: new Date().toISOString() });
        logger.info(`[scheduled:${name}] completed`, { requestId });
        res.json({ ok: true, name, triggeredAt: new Date().toISOString() });
      } catch (err: unknown) {
        if (err instanceof ApiError) {
          res.status(err.code).json({ error: err.toResponse() });
        } else {
          const error = err instanceof Error ? err : new Error(String(err));
          logger.error(`[scheduled:${name}] error`, { requestId, message: error.message });
          this.options.onError?.(error, { callable: name, requestId });
          res.status(500).json({ error: { code: 500, message: 'Internal server error' } });
        }
      }
    });
  }

  /**
   * Returns the underlying Express application.
   * Use this when deploying to Vercel or any platform that expects a Node.js
   * http.Handler instead of a running server (e.g. `export default adapter.getApp()`).
   */
  getApp(): Express {
    return this.app;
  }

  start(port = 8080): Promise<void> {
    return new Promise((resolve) => {
      this.app.listen(port, () => {
        logger.info(`[ExpressAdapter] listening on :${port}`);
        resolve();
      });
    });
  }
}
