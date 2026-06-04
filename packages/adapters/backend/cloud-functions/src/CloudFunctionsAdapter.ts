import { randomUUID } from 'node:crypto';
import { onRequest, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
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
import { logger } from '@vue-firebase-express/shared';

export interface ErrorContext {
  callable?: string;
  route?: string;
  uid?: string;
  requestId?: string;
}

export interface CloudFunctionsAdapterOptions {
  region?: string;
  cors?: string | string[] | boolean;
  /** Called on every unhandled error. Wire up Sentry or any error reporter here. */
  onError?: (error: Error, context: ErrorContext) => void;
}

export class CloudFunctionsAdapter implements BackendPort {
  private exports_: Record<string, unknown> = {};
  private readonly region: string;
  private readonly cors: string | string[] | boolean;
  private readonly onError?: (error: Error, context: ErrorContext) => void;

  constructor(options: CloudFunctionsAdapterOptions = {}) {
    this.region = options.region ?? 'us-central1';
    this.cors = options.cors ?? true;
    this.onError = options.onError;
  }

  registerRoute(method: HttpMethod, path: string, handler: RouteHandler): void {
    const name = path.replace(/^\//, '').replaceAll('/', '_') || 'root';

    const fn = onRequest({ region: this.region, cors: this.cors }, async (req, res) => {
      const requestId = (req.headers['x-request-id'] as string) ?? randomUUID();
      res.setHeader('x-request-id', requestId);

      if (req.method !== method) {
        res.status(405).json({ error: `Method ${req.method} not allowed` });
        return;
      }

      const backendReq: BackendRequest = {
        body: req.body as unknown,
        params: req.params,
        query: req.query as Record<string, string>,
        headers: req.headers as Record<string, string | string[]>,
      };

      let statusCode = 200;
      const backendRes: BackendResponse = {
        status: (code: number) => { statusCode = code; res.status(code); return backendRes; },
        json:   (data: unknown) => { res.status(statusCode).json(data); },
        send:   (data: string)  => { res.status(statusCode).send(data); },
      };

      try {
        await handler(backendReq, backendRes);
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        logger.error(`[route:${name}] unhandled error`, { requestId, message: error.message });
        this.onError?.(error, { route: name, requestId });
        res.status(500).json({ error: 'Internal server error' });
      }
    });

    this.exports_[name] = fn;
  }

  registerCallable<TData = unknown, TResult = unknown>(
    name: string,
    handler: CallableHandler<TData, TResult>,
  ): void {
    const fn = onCall({ region: this.region }, async (request) => {
      const requestId = randomUUID();
      const uid = request.auth?.uid;

      const ctx: CallableContext = {
        auth: request.auth
          ? { uid: request.auth.uid, token: request.auth.token }
          : undefined,
        requestId,
      };

      try {
        const result = await handler(request.data as TData, ctx);
        return JSON.parse(JSON.stringify(result, (_key, val) =>
          val instanceof Date ? val.toISOString() : val,
        ));
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        logger.error(`[callable:${name}] error`, { requestId, uid, message: error.message });
        this.onError?.(error, { callable: name, uid, requestId });
        throw err;
      }
    });

    this.exports_[name] = fn;
  }

  registerScheduled(name: string, schedule: string, handler: ScheduledHandler): void {
    const fn = onSchedule({ schedule, region: this.region }, async (event) => {
      const requestId = randomUUID();
      logger.info(`[scheduled:${name}] triggered`, { requestId, scheduleTime: event.scheduleTime });
      try {
        await handler({ scheduleTime: event.scheduleTime });
        logger.info(`[scheduled:${name}] completed`, { requestId });
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        logger.error(`[scheduled:${name}] error`, { requestId, message: error.message });
        this.onError?.(error, { callable: name, requestId });
        throw err;
      }
    });
    this.exports_[name] = fn;
  }

  async start(): Promise<void> {
    logger.info('CloudFunctionsAdapter: Firebase manages the HTTP server');
  }

  getExports(): Record<string, unknown> {
    return this.exports_;
  }
}
