import { Hono } from 'hono';
import { cors } from 'hono/cors';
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
import { ApiError } from '@vue-firebase-express/shared';

// Bun global is available in the Bun runtime — typed by @types/bun in the consuming package
declare const Bun: {
  serve(options: { port: number; fetch: (req: Request) => Response | Promise<Response> }): { port: number };
};

export interface BunAdapterOptions {
  /**
   * Verifies a Firebase ID token from the Authorization header.
   * Inject admin.auth().verifyIdToken in your index.ts.
   *
   * Example:
   *   import * as admin from 'firebase-admin';
   *   const adapter = new BunAdapter({
   *     verifyToken: (token) => admin.auth().verifyIdToken(token),
   *   });
   */
  verifyToken?: (token: string) => Promise<{ uid: string; [key: string]: unknown }>;
  /** Hono cors middleware options. Defaults to allow all origins. */
  cors?: Parameters<typeof cors>[0];
}

export class BunAdapter implements BackendPort {
  private readonly app: Hono;
  private readonly options: BunAdapterOptions;

  constructor(options: BunAdapterOptions = {}) {
    this.options = options;
    this.app = new Hono();
    this.app.use('*', cors(options.cors));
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

    return {
      body,
      params: c.req.param() as Record<string, string>,
      query,
      headers,
    };
  }

  private buildRes(c: Context): { res: BackendResponse; reply: () => Response } {
    let statusCode = 200;
    let responseBody: unknown = null;
    let isJson = true;
    let resolved = false;

    const res: BackendResponse = {
      status: (code) => { statusCode = code; return res; },
      json: (data) => {
        if (resolved) return;
        resolved = true;
        responseBody = data;
        isJson = true;
      },
      send: (data) => {
        if (resolved) return;
        resolved = true;
        responseBody = data;
        isJson = false;
      },
    };

    const reply = () =>
      isJson
        ? c.json(responseBody as Record<string, unknown>, statusCode)
        : c.text(responseBody as string, statusCode);

    return { res, reply };
  }

  registerRoute(method: HttpMethod, path: string, handler: RouteHandler): void {
    this.app.on(method, path, async (c: Context) => {
      const body = await this.parseBody(c);
      const { res, reply } = this.buildRes(c);
      await handler(this.toBackendReq(c, body), res);
      return reply();
    });
  }

  registerCallable<TData = unknown, TResult = unknown>(
    name: string,
    handler: CallableHandler<TData, TResult>,
  ): void {
    this.app.post(`/__callable/${name}`, async (c: Context) => {
      const body = (await c.req.json()) as { data: TData };

      const ctx: CallableContext = { auth: undefined };
      const authHeader = c.req.header('authorization') ?? '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

      if (token && this.options.verifyToken) {
        try {
          const decoded = await this.options.verifyToken(token);
          ctx.auth = { uid: decoded.uid, token: decoded };
        } catch {
          // Invalid token — let requireAuth() in the handler throw ApiError(401)
        }
      }

      try {
        const result = await handler(body.data, ctx);
        return c.json({ result });
      } catch (err: unknown) {
        if (err instanceof ApiError) {
          return c.json({ error: err.toResponse() }, err.code);
        }
        const message = err instanceof Error ? err.message : 'Internal error';
        return c.json({ error: { code: 500, message } }, 500);
      }
    });
  }

  registerScheduled(name: string, schedule: string, handler: ScheduledHandler): void {
    console.warn(
      `[BunAdapter] "${name}" scheduled as "${schedule}". ` +
        `Call GET /__scheduled/${name} from an external cron service (GitHub Actions, Cloud Scheduler, etc.).`,
    );
    this.app.get(`/__scheduled/${name}`, async (c: Context) => {
      try {
        await handler({ scheduleTime: new Date().toISOString() });
        return c.json({ ok: true, name, triggeredAt: new Date().toISOString() });
      } catch (err: unknown) {
        if (err instanceof ApiError) {
          return c.json({ error: err.toResponse() }, err.code);
        }
        const message = err instanceof Error ? err.message : 'Internal error';
        return c.json({ error: { code: 500, message } }, 500);
      }
    });
  }

  start(port = 8080): Promise<void> {
    Bun.serve({ port, fetch: this.app.fetch });
    console.log(`[BunAdapter] listening on :${port}`);
    return Promise.resolve();
  }
}
