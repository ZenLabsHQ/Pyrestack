// Pattern source: training-portal/packages/functions/src/index.ts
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

export class ExpressAdapter implements BackendPort {
  private readonly app: Express;

  constructor() {
    this.app = express();
    this.app.use(cors());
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
          status: (code: number) => {
            res.status(code);
            return backendRes;
          },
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
      const { data, auth } = req.body as {
        data: TData;
        auth?: { uid: string; token: Record<string, unknown> };
      };

      const context: CallableContext = {
        auth: auth ? { uid: auth.uid, token: auth.token } : undefined,
      };

      try {
        const result = await handler(data, context);
        res.json({ result });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Internal error';
        res.status(500).json({ error: { message } });
      }
    });
  }

  registerScheduled(name: string, _schedule: string, handler: ScheduledHandler): void {
    console.warn(
      `ExpressAdapter: Scheduled function "${name}" registered with schedule "${_schedule}". ` +
        'Express does not natively support cron scheduling. ' +
        'Use an external cron service (GitHub Actions, Cloud Scheduler, etc.) to call ' +
        `GET /__scheduled/${name} on your desired schedule.`,
    );

    this.app.get(`/__scheduled/${name}`, async (_req: Request, res: Response) => {
      try {
        await handler({ scheduleTime: new Date().toISOString() });
        res.json({ ok: true, name, triggeredAt: new Date().toISOString() });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Internal error';
        res.status(500).json({ error: { message } });
      }
    });
  }

  start(port = 8080): Promise<void> {
    return new Promise((resolve) => {
      this.app.listen(port, () => {
        console.log(`ExpressAdapter: listening on port ${port}`);
        resolve();
      });
    });
  }
}
