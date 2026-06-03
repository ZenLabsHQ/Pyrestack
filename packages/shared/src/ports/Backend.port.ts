export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface BackendRequest {
  body: unknown;
  params: Record<string, string>;
  query: Record<string, string>;
  headers: Record<string, string | string[]>;
}

export interface BackendResponse {
  status(code: number): BackendResponse;
  json(data: unknown): void;
  send(data: string): void;
}

export type RouteHandler = (req: BackendRequest, res: BackendResponse) => Promise<void> | void;

export interface CallableContext {
  auth?: { uid: string; token: Record<string, unknown> };
}

export interface ScheduledEvent {
  scheduleTime: string;
}

export type CallableHandler<TData = unknown, TResult = unknown> = (
  data: TData,
  context: CallableContext
) => Promise<TResult>;

export type ScheduledHandler = (event: ScheduledEvent) => Promise<void>;

/**
 * Backend runtime port. Implement for Express, Cloud Functions, Bun, etc.
 * Pattern source: training-portal/packages/functions/src/index.ts (export shape)
 */
export interface BackendPort {
  registerRoute(method: HttpMethod, path: string, handler: RouteHandler): void;
  registerCallable<TData = unknown, TResult = unknown>(
    name: string,
    handler: CallableHandler<TData, TResult>
  ): void;
  registerScheduled(name: string, schedule: string, handler: ScheduledHandler): void;
  start(port?: number): Promise<void>;
}
