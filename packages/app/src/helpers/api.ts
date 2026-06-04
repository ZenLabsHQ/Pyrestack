import { createCaller, apiConfigFromEnv } from '@shared/helpers/api';
import type { User } from '@shared/models/User';

const config = apiConfigFromEnv(import.meta.env);

// Public — no auth required
export const ping = createCaller<void, { pong: boolean; timestamp: string }>('ping', config);

// Auth required — returns the caller's Firestore user document
export const getProfile = createCaller<void, User>('getProfile', config);
