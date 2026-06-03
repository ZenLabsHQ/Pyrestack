// Pattern source: training-portal/packages/shared/src/stores/cache.ts (exact pattern — do not alter logic)
/// <reference types="pinia-plugin-persistedstate" />
import { defineStore } from 'pinia';
import { ref } from 'vue';
import { useLoader } from '../hooks/loader';

export const EmptyArrayCheck = <T extends Array<unknown>>(data: T): boolean => data.length === 0;

export type CacheReloadPolicy = 'once' | 'never' | 'always';
export type CacheReadFn<T> = () => Promise<T>;
export type CacheReadWithKeyFn<T> = (key: string) => Promise<T>;
export type CacheLoadFn<T> = (blocking?: boolean, refreshCache?: CacheReloadPolicy) => Promise<T>;
export type CacheLoadFnWithKey<T> = (
  key: string,
  blocking?: boolean,
  refreshCache?: CacheReloadPolicy
) => Promise<T>;

/**
 * Creates a Pinia store with lazy-loading, localStorage persistence, and reload policies.
 *
 * @param name - Unique store name (used as Pinia store id and localStorage key)
 * @param initialValue - Default value before first load
 * @param readFromDb - Async function that fetches data from the database
 * @param isEmpty - Predicate to detect an empty/unloaded cache
 *
 * Usage in loadAndUpdateCache(blocking, reloadPolicy):
 * - blocking=true: awaits fresh data before resolving. Use in router guards.
 * - blocking=false (default): returns cached value immediately.
 * - 'once': refresh in background the first time after app load (state.finished === false).
 * - 'never': never background-refresh; return cache as-is.
 * - 'always': always background-refresh after returning cache.
 */
export function defineCacheStore<T>(
  name: string,
  initialValue: T,
  readFromDb: CacheReadFn<T>,
  isEmpty: (data: T) => boolean
) {
  return defineStore(
    name,
    () => {
      const cache = ref<T>(initialValue);
      const { wrapPromiseFn, state, reset } = useLoader();

      function setCache(value: T) {
        cache.value = value;
      }

      function clearCache() {
        cache.value = initialValue;
        reset();
      }

      const loadAndUpdateCache: CacheLoadFn<T> = async function loadAndUpdateCache(
        blocking = false,
        refreshCache: CacheReloadPolicy = 'once'
      ): Promise<T> {
        if (blocking || isEmpty(cache.value)) {
          return wrapPromiseFn(readFromDb)().then((data: T) => {
            cache.value = data;
            return data;
          });
        } else {
          const p = Promise.resolve(cache.value as T);
          if (refreshCache === 'always' || (refreshCache === 'once' && !state.finished)) {
            wrapPromiseFn(readFromDb)().then((data) => {
              cache.value = data;
            });
          }
          return p;
        }
      };

      return {
        cache,
        setCache,
        clearCache,
        loadAndUpdateCache,
        state,
      };
    },
    {
      persist: {
        pick: ['cache'],
      },
    }
  );
}

/**
 * Convenience wrapper for array-typed cache stores.
 * isEmpty is pre-wired to check array length.
 */
export function defineArrayCacheStore<T>(
  name: string,
  initialValue: T[],
  readFromDb: () => Promise<T[]>
) {
  return defineCacheStore<T[]>(name, initialValue, readFromDb, (data) => EmptyArrayCheck(data));
}

/**
 * Key-partitioned cache store (e.g., per-user or per-entity caches).
 * Pattern source: training-portal/packages/shared/src/stores/cache.ts (defineObjectCacheStore)
 */
export function defineObjectCacheStore<T>(
  name: string,
  initialValue: Record<string, T>,
  readFromDb: CacheReadWithKeyFn<T>
) {
  return defineStore(
    name,
    () => {
      const cache = ref<Record<string, T>>(initialValue);
      const { wrapPromiseFn, state } = useLoader();

      function setCache(value: Record<string, T>) {
        cache.value = value;
      }

      function clearCache() {
        cache.value = initialValue;
      }

      function setItem(key: string, value: T) {
        cache.value = { ...cache.value, [key]: value };
      }

      function removeItem(key: string) {
        cache.value = Object.fromEntries(Object.entries(cache.value).filter(([k]) => k !== key));
      }

      function getItem(key: string): T | undefined {
        return cache.value[key];
      }

      const loadAndUpdateCache: CacheLoadFnWithKey<T> = async function loadAndUpdateCache(
        key: string,
        blocking = false,
        refreshCache: CacheReloadPolicy = 'once'
      ): Promise<T> {
        if (blocking || !(key in cache.value) || cache.value[key] === undefined) {
          return wrapPromiseFn(() => readFromDb(key))().then((data: T) => {
            cache.value = { ...cache.value, [key]: data };
            return data;
          });
        } else {
          const p = Promise.resolve(cache.value[key] as T);
          if (refreshCache === 'always' || (refreshCache === 'once' && !state.finished)) {
            wrapPromiseFn(() => readFromDb(key))().then((data) => {
              cache.value = { ...cache.value, [key]: data };
            });
          }
          return p;
        }
      };

      return {
        cache,
        setCache,
        clearCache,
        loadAndUpdateCache,
        state,
        setItem,
        removeItem,
        getItem,
      };
    },
    { persist: true }
  );
}
