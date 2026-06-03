import express, { type Express, type Request, type Response } from 'express';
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
import { ApiError } from '@vue-firebase-express/shared';

export interface ExpressAdapterOptions {
  cors?: Parameters<typeof cors>[0];
  /**
   * Verifies a Firebase ID token from the Authorization header.
   * Inject admin.auth().verifyIdToken in your index.ts so this adapter
   * has no direct firebase-admin dependency.
   *
   * Example (in packages/<name>/src/index.ts):
   *   import * as admin from 'firebase-admin';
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
    this.app.use(cors(options.cors));
    this.app.use(express.json());
  }

  registerRoute(method: HttpMethod, path: string, handler: RouteHandler): void {
    this.app[method.toLowerCase() as Lowercase<HttpMethod>](
      path,
      async (req: Request, res: Response) => {
        const backendReq: BackendRequest = {
          body: req.body,
          params: req.params,
          query: req.query as Record<string, string>,
          headers: req.headers as Record<string, string | string[]>,
        };
        const backendRes: BackendResponse = {
          status: (code: number) => { res.status(code); return backendRes; },
          json: (data: unknown) => res.json(data),
          send: (data: string) => res.send(data),
        };
        await handler(backendReq, backendRes);
      },
    );
  }

  registerCallable<TData = unknown, TResult = unknown>(
    name: string,
    handler: CallableHandler<TData, TResult>,
  ): void {
    this.app.post(`/__callable/${name}`, async (req: Request, res: Response) => {
      const body = req.body as { data: TData };

      const ctx: CallableContext = { auth: undefined };
      const authHeader = (req.headers['authorization'] as string) ?? '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

      if (token && this.options.verifyToken) {
        try {
          const decoded = await this.options.verifyToken(token);
          ctx.auth = { uid: decoded.uid, token: decoded };
        } catch {
          // Token invalid — let requireAuth() in the handler throw ApiError(401)
        }
      }

      try {
        const result = await handler(body.data, ctx);
        res.json({ result });
      } catch (err: unknown) {
        if (err instanceof ApiError) {
          res.status(err.code).json({ error: err.toResponse() });
        } else {
          const message = err instanceof Error ? err.message : 'Internal error';
          res.status(500).json({ error: { code: 500, message } });
        }
      }
    });
  }

  registerScheduled(name: string, schedule: string, handler: ScheduledHandler): void {
    console.warn(
      `[ExpressAdapter] "${name}" scheduled as "${schedule}". ` +
        `Call GET /__scheduled/${name} from an external cron service (GitHub Actions, Cloud Scheduler, etc.).`,
    );
    this.app.get(`/__scheduled/${name}`, async (_req: Request, res: Response) => {
      try {
        await handler({ scheduleTime: new Date().toISOString() });
        res.json({ ok: true, name, triggeredAt: new Date().toISOString() });
      } catch (err: unknown) {
        if (err instanceof ApiError) {
          res.status(err.code).json({ error: err.toResponse() });
        } else {
          const message = err instanceof Error ? err.message : 'Internal error';
          res.status(500).json({ error: { code: 500, message } });
        }
      }
    });
  }

  start(port = 8080): Promise<void> {
    return new Promise((resolve) => {
      this.app.listen(port, () => {
        console.log(`[ExpressAdapter] listening on :${port}`);
        resolve();
      });
    });
  }
}
