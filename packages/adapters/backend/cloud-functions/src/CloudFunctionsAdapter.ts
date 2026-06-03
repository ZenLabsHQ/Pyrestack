// Pattern source: training-portal/packages/functions/src/index.ts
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

export class CloudFunctionsAdapter implements BackendPort {
  private exports_: Record<string, unknown> = {};

  registerRoute(method: HttpMethod, path: string, handler: RouteHandler): void {
    // Derive a valid Cloud Functions name from the path:
    //   /api/users  →  api_users
    const name = path.replace(/^\//, '').replace(/\//g, '_') || 'root';

    const fn = onRequest((req, res) => {
      const backendReq: BackendRequest = {
        body: req.body as unknown,
        params: req.params,
        query: req.query as Record<string, string>,
        headers: req.headers as Record<string, string | string[]>,
      };

      let statusCode = 200;

      const backendRes: BackendResponse = {
        status: (code: number) => {
          statusCode = code;
          res.status(code);
          return backendRes;
        },
        json: (data: unknown) => {
          res.status(statusCode).json(data);
        },
        send: (data: string) => {
          res.status(statusCode).send(data);
        },
      };

      // Cloud Functions v2 routes all methods through a single onRequest handler.
      // Honour the registered method; return 405 for mismatches.
      if (req.method !== method) {
        res.status(405).json({ error: `Method ${req.method} not allowed. Expected ${method}.` });
        return;
      }

      void handler(backendReq, backendRes);
    });

    this.exports_[name] = fn;
  }

  registerCallable<TData = unknown, TResult = unknown>(
    name: string,
    handler: CallableHandler<TData, TResult>,
  ): void {
    const fn = onCall({}, async (request) => {
      const ctx: CallableContext = {
        auth: request.auth
          ? {
              uid: request.auth.uid,
              token: request.auth.token as Record<string, unknown>,
            }
          : undefined,
      };

      return handler(request.data as TData, ctx);
    });

    this.exports_[name] = fn;
  }

  registerScheduled(name: string, schedule: string, handler: ScheduledHandler): void {
    const fn = onSchedule({ schedule }, async (event) => {
      await handler({ scheduleTime: event.scheduleTime });
    });

    this.exports_[name] = fn;
  }

  /** No-op: Firebase manages the HTTP server lifecycle. */
  async start(): Promise<void> {
    console.log('CloudFunctionsAdapter: start() is a no-op; Firebase handles the server');
  }

  /**
   * Returns the collected Cloud Functions exports map.
   *
   * Usage in functions/src/index.ts:
   *   module.exports = adapter.getExports();
   */
  getExports(): Record<string, unknown> {
    return this.exports_;
  }
}
