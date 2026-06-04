import { randomUUID } from 'crypto';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import type { Context } from 'hono';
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

declare const Bun: {
  serve(options: { port: number; fetch: (req: Request) => Response | Promise<Response> }): { port: number };
};

export interface ErrorContext {
  callable?: string;
  route?: string;
  uid?: string;
  requestId?: string;
}

export interface BunAdapterOptions {
  verifyToken?: (token: string) => Promise<{ uid: string; [key: string]: unknown }>;
  cors?: Parameters<typeof cors>[0];
  /** Called on every unhandled error. Wire up Sentry or any error reporter here. */
  onError?: (error: Error, context: ErrorContext) => void;
}

export class BunAdapter implements BackendPort {
  private readonly app: Hono;
  private readonly options: BunAdapterOptions;

  constructor(options: BunAdapterOptions = {}) {
    this.options = options;
    this.app = new Hono();
    this.app.use('*', secureHeaders());
    this.app.use('*', cors(options.cors));

    // Request ID middleware
    this.app.use('*', async (c: Context, next) => {
      const requestId = c.req.header('x-request-id') ?? randomUUID();
      c.set('requestId', requestId);
      c.header('x-request-id', requestId);
      await next();
    });
  }

  private async parseBody(c: Context): Promise<unknown> {
    const method = c.req.method.toUpperCase();
    if (method === 'GET' || method === 'DELETE') return undefined;
    const ct = c.req.header('content-type') ?? '';
    if (ct.includes('application/json')) {
      try { return await c.req.json(); } catch { return undefined; }
    }
    return c.req.text();
  }

  private toBackendReq(c: Context, body: unknown): BackendRequest {
    const url = new URL(c.req.url);
    const query: Record<string, string> = {};
    url.searchParams.forEach((v, k) => { query[k] = v; });
    const headers: Record<string, string | string[]> = {};
    c.req.raw.headers.forEach((v, k) => { headers[k] = v; });
    return { body, params: c.req.param() as Record<string, string>, query, headers };
  }

  private buildRes(c: Context): { res: BackendResponse; reply: () => Response } {
    let statusCode = 200;
    let responseBody: unknown = null;
    let isJson = true;
    let resolved = false;

    const res: BackendResponse = {
      status: (code) => { statusCode = code; return res; },
      json: (data) => { if (!resolved) { resolved = true; responseBody = data; isJson = true; } },
      send: (data) => { if (!resolved) { resolved = true; responseBody = data; isJson = false; } },
    };

    const reply = () =>
      isJson
        ? c.json(responseBody as Record<string, unknown>, statusCode)
        : c.text(responseBody as string, statusCode);

    return { res, reply };
  }

  registerRoute(method: HttpMethod, path: string, handler: RouteHandler): void {
    this.app.on(method, path, async (c: Context) => {
      const requestId = c.get('requestId') as string;
      const body = await this.parseBody(c);
      const { res, reply } = this.buildRes(c);
      try {
        await handler(this.toBackendReq(c, body), res);
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        logger.error(`[route:${path}] unhandled error`, { requestId, message: error.message });
        this.options.onError?.(error, { route: path, requestId });
        return c.json({ error: 'Internal server error' }, 500);
      }
      return reply();
    });
  }

  registerCallable<TData = unknown, TResult = unknown>(
    name: string,
    handler: CallableHandler<TData, TResult>,
  ): void {
    this.app.post(`/__callable/${name}`, async (c: Context) => {
      const requestId = c.get('requestId') as string;
      const body = (await c.req.json()) as { data: TData };

      const ctx: CallableContext = { auth: undefined, requestId };
      const authHeader = c.req.header('authorization') ?? '';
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
        return c.json({ result });
      } catch (err: unknown) {
        if (err instanceof ApiError) {
          return c.json({ error: err.toResponse() }, err.code);
        }
        const error = err instanceof Error ? err : new Error(String(err));
        logger.error(`[callable:${name}] unhandled error`, { requestId, uid: ctx.auth?.uid, message: error.message });
        this.options.onError?.(error, { callable: name, uid: ctx.auth?.uid, requestId });
        return c.json({ error: { code: 500, message: 'Internal server error' } }, 500);
      }
    });
  }

  registerScheduled(name: string, schedule: string, handler: ScheduledHandler): void {
    logger.warn(`[BunAdapter] "${name}" scheduled as "${schedule}". Expose via GET /__scheduled/${name}.`);
    this.app.get(`/__scheduled/${name}`, async (c: Context) => {
      const requestId = c.get('requestId') as string;
      logger.info(`[scheduled:${name}] triggered`, { requestId });
      try {
        await handler({ scheduleTime: new Date().toISOString() });
        logger.info(`[scheduled:${name}] completed`, { requestId });
        return c.json({ ok: true, name, triggeredAt: new Date().toISOString() });
      } catch (err: unknown) {
        if (err instanceof ApiError) {
          return c.json({ error: err.toResponse() }, err.code);
        }
        const error = err instanceof Error ? err : new Error(String(err));
        logger.error(`[scheduled:${name}] error`, { requestId, message: error.message });
        this.options.onError?.(error, { callable: name, requestId });
        return c.json({ error: { code: 500, message: 'Internal server error' } }, 500);
      }
    });
  }

  start(port = 8080): Promise<void> {
    Bun.serve({ port, fetch: this.app.fetch });
    logger.info(`[BunAdapter] listening on :${port}`);
    return Promise.resolve();
  }
}
