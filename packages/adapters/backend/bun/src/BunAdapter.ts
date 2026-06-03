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

// Minimal ambient declaration so this file compiles without @types/bun at the
// port layer. Consumers running under the Bun runtime will have the full types
// via their devDependency.
declare global {
  // eslint-disable-next-line no-var
  var Bun: {
    serve(options: {
      port: number;
      fetch: (req: Request) => Promise<Response>;
    }): void;
  };
}

interface RouteEntry {
  method: HttpMethod;
  handler: RouteHandler;
}

export class BunAdapter implements BackendPort {
  private readonly routes = new Map<string, RouteEntry>();
  private readonly callables = new Map<string, CallableHandler>();
  private readonly scheduled = new Map<string, ScheduledHandler>();

  registerRoute(method: HttpMethod, path: string, handler: RouteHandler): void {
    this.routes.set(`${method}:${path}`, { method, handler });
  }

  registerCallable<TData = unknown, TResult = unknown>(
    name: string,
    handler: CallableHandler<TData, TResult>,
  ): void {
    // Store as a generic CallableHandler; the TData/TResult cast happens at
    // call time inside handleRequest.
    this.callables.set(name, handler as CallableHandler);
    this.routes.set(`POST:/__callable/${name}`, {
      method: 'POST',
      handler: async (req, res) => {
        const body = req.body as {
          data: TData;
          auth?: { uid: string; token: Record<string, unknown> };
        };
        const ctx: CallableContext = {
          auth: body.auth ? { uid: body.auth.uid, token: body.auth.token } : undefined,
        };
        try {
          const result = await handler(body.data, ctx);
          res.json({ result });
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : 'Internal error';
          res.status(500).json({ error: { message } });
        }
      },
    });
  }

  registerScheduled(name: string, _schedule: string, handler: ScheduledHandler): void {
    console.warn(
      `BunAdapter: Scheduled function "${name}" registered with schedule "${_schedule}". ` +
        'Bun does not natively support cron scheduling. ' +
        'Use an external cron service to call GET /__scheduled/' +
        name +
        ' on your desired schedule.',
    );

    this.scheduled.set(name, handler);
    this.routes.set(`GET:/__scheduled/${name}`, {
      method: 'GET',
      handler: async (_req, res) => {
        try {
          await handler({ scheduleTime: new Date().toISOString() });
          res.json({ ok: true, name, triggeredAt: new Date().toISOString() });
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : 'Internal error';
          res.status(500).json({ error: { message } });
        }
      },
    });
  }

  start(port = 8080): Promise<void> {
    Bun.serve({ port, fetch: this.handleRequest.bind(this) });
    console.log(`BunAdapter: listening on port ${port}`);
    return Promise.resolve();
  }

  async handleRequest(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const method = req.method.toUpperCase() as HttpMethod;
    const pathname = url.pathname;

    const key = `${method}:${pathname}`;
    const entry = this.routes.get(key);

    if (!entry) {
      return new Response('Not found', { status: 404 });
    }

    // Parse body for non-GET/HEAD requests
    let body: unknown = undefined;
    if (method !== 'GET' && method !== 'DELETE') {
      const contentType = req.headers.get('content-type') ?? '';
      if (contentType.includes('application/json')) {
        try {
          body = (await req.json()) as unknown;
        } catch {
          body = undefined;
        }
      } else {
        body = await req.text();
      }
    }

    // Convert query params
    const query: Record<string, string> = {};
    url.searchParams.forEach((value, key) => {
      query[key] = value;
    });

    // Convert headers
    const headers: Record<string, string | string[]> = {};
    req.headers.forEach((value, key) => {
      headers[key] = value;
    });

    const backendReq: BackendRequest = {
      body,
      params: {},
      query,
      headers,
    };

    // Accumulate response state
    let statusCode = 200;
    let responseBody: string | null = null;
    let responseContentType = 'text/plain';
    let resolved = false;

    const backendRes: BackendResponse = {
      status: (code: number) => {
        statusCode = code;
        return backendRes;
      },
      json: (data: unknown) => {
        if (resolved) return;
        resolved = true;
        responseBody = JSON.stringify(data);
        responseContentType = 'application/json';
      },
      send: (data: string) => {
        if (resolved) return;
        resolved = true;
        responseBody = data;
        responseContentType = 'text/plain';
      },
    };

    await entry.handler(backendReq, backendRes);

    return new Response(responseBody ?? '', {
      status: statusCode,
      headers: { 'Content-Type': responseContentType },
    });
  }
}
