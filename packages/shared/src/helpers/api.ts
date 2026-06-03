import { getApp } from 'firebase/app';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { getAuth } from 'firebase/auth';
import { ApiError } from '../models/ApiError';
import type { ApiErrorResponse } from '../models/ApiError';

/**
 * 'cloud-functions' — uses Firebase httpsCallable (Auth token attached automatically)
 * 'express' | 'bun'  — uses fetch POST to baseUrl/__callable/name (Auth token attached from getIdToken())
 */
export type BackendMode = 'cloud-functions' | 'express' | 'bun';

export interface ApiClientConfig {
  mode: BackendMode;
  region?: string;   // cloud-functions: function region, e.g. 'us-central1'
  baseUrl?: string;  // express/bun: server URL, e.g. 'http://localhost:8080'
}

async function getIdToken(): Promise<string | null> {
  try {
    const user = getAuth().currentUser;
    return user ? await user.getIdToken() : null;
  } catch {
    return null;
  }
}

/**
 * Creates a typed caller for a single callable function.
 *
 * All mutations (create, update, delete) go through callables — no HTTP verbs needed.
 * The callable name is the operation name, e.g. 'createPost', 'updateUser', 'deleteComment'.
 *
 * Auth is handled automatically:
 *   cloud-functions mode — Firebase SDK attaches the ID token
 *   express/bun mode     — this function gets the token via getIdToken() and sends Authorization header
 *
 * Example:
 *   const getProfile = createCaller<void, User>('getProfile', config);
 *   const updateUser = createCaller<{ id: string; name: string }, User>('updateUser', config);
 *   const deletePost = createCaller<{ postId: string }, void>('deletePost', config);
 */
export function createCaller<TData = void, TResult = void>(
  name: string,
  config: ApiClientConfig,
): (data: TData) => Promise<TResult> {
  if (config.mode === 'cloud-functions') {
    return async (data: TData): Promise<TResult> => {
      const fn = httpsCallable<TData, TResult | ApiErrorResponse>(
        getFunctions(getApp(), config.region),
        name,
      );
      const result = await fn(data);
      const raw = result.data as Record<string, unknown>;
      if (raw !== null && typeof raw === 'object' && 'code' in raw && 'message' in raw) {
        throw new ApiError(raw.code as number, raw.message as string);
      }
      return result.data as TResult;
    };
  }

  // express or bun — same HTTP protocol, different runtime on the server
  const baseUrl = config.baseUrl ?? '';
  return async (data: TData): Promise<TResult> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };

    const token = await getIdToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const response = await fetch(`${baseUrl}/__callable/${name}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ data }),
    });

    const json = (await response.json()) as { result?: TResult; error?: { message?: string } };

    if (!response.ok || json.error) {
      throw new ApiError(response.status, json.error?.message ?? 'Request failed');
    }

    return json.result as TResult;
  };
}

/**
 * Builds an ApiClientConfig from Vite env vars.
 * Place this in your app's helpers/api.ts and import it.
 *
 * .env.local:
 *   VITE_BACKEND=cloud-functions          # or express / bun
 *   VITE_BACKEND_URL=http://localhost:8080 # required for express/bun
 */
export function apiConfigFromEnv(env: {
  VITE_BACKEND?: string;
  VITE_BACKEND_URL?: string;
  VITE_BACKEND_REGION?: string;
}): ApiClientConfig {
  const mode = (env.VITE_BACKEND ?? 'cloud-functions') as BackendMode;
  return {
    mode,
    region: env.VITE_BACKEND_REGION ?? 'us-central1',
    baseUrl: env.VITE_BACKEND_URL,
  };
}

export function createApi<T extends Record<string, string>>(
  callers: T,
  config: ApiClientConfig,
): { [K in keyof T]: (data: unknown) => Promise<unknown> } {
  return Object.fromEntries(
    Object.entries(callers).map(([key, name]) => [key, createCaller(name, config)]),
  ) as { [K in keyof T]: (data: unknown) => Promise<unknown> };
}
