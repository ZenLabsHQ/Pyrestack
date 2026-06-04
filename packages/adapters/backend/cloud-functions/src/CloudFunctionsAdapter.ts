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

export interface CloudFunctionsAdapterOptions {
  region?: string;
  cors?: string | string[] | boolean;
}

export class CloudFunctionsAdapter implements BackendPort {
  private exports_: Record<string, unknown> = {};
  private region: string;
  private cors: string | string[] | boolean;

  constructor(options: CloudFunctionsAdapterOptions = {}) {
    this.region = options.region ?? 'us-central1';
    this.cors = options.cors ?? true;
  }

  registerRoute(method: HttpMethod, path: string, handler: RouteHandler): void {
    const name = path.replace(/^\//, '').replace(/\//g, '_') || 'root';

    const fn = onRequest({ region: this.region, cors: this.cors }, (req, res) => {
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
        json: (data: unknown) => { res.status(statusCode).json(data); },
        send: (data: string) => { res.status(statusCode).send(data); },
      };

      void handler(backendReq, backendRes);
    });

    this.exports_[name] = fn;
  }

  registerCallable<TData = unknown, TResult = unknown>(
    name: string,
    handler: CallableHandler<TData, TResult>,
  ): void {
    const fn = onCall({ region: this.region }, async (request) => {
      const ctx: CallableContext = {
        auth: request.auth
          ? { uid: request.auth.uid, token: request.auth.token as Record<string, unknown> }
          : undefined,
      };
      const result = await handler(request.data as TData, ctx);
      return JSON.parse(JSON.stringify(result, (_key, val) =>
        val instanceof Date ? val.toISOString() : val
      ));
    });

    this.exports_[name] = fn;
  }

  registerScheduled(name: string, schedule: string, handler: ScheduledHandler): void {
    const fn = onSchedule({ schedule, region: this.region }, async (event) => {
      await handler({ scheduleTime: event.scheduleTime });
    });
    this.exports_[name] = fn;
  }

  async start(): Promise<void> {
    console.log('CloudFunctionsAdapter: Firebase manages the HTTP server');
  }

  getExports(): Record<string, unknown> {
    return this.exports_;
  }
}
