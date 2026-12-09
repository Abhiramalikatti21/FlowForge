import { createHash } from 'node:crypto';
import { env } from '../config/env.js';
import { getRedisClient } from './client.js';

export interface CacheLookupResult<T> {
  value: T;
  cached: boolean;
}

export interface CacheStore {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T, ttlSeconds: number): Promise<void>;
}

export function buildCacheKey(prefix: string, parts: unknown[]): string {
  const hash = createHash('sha256')
    .update(JSON.stringify(parts))
    .digest('hex')
    .slice(0, 24);
  return `flowforge:cache:${prefix}:${hash}`;
}

export const redisCacheStore: CacheStore = {
  async get<T>(key: string): Promise<T | null> {
    const client = getRedisClient();
    if (!client) {
      return null;
    }
    try {
      const raw = await client.get(key);
      if (!raw) {
        return null;
      }
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  },

  async set<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    const client = getRedisClient();
    if (!client || ttlSeconds <= 0) {
      return;
    }
    try {
      await client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch {
      // Cache writes are best-effort
    }
  },
};

export async function cacheGetOrCompute<T>(
  key: string,
  ttlSeconds: number = env.cacheTtlSeconds,
  compute: () => Promise<T>,
  store: CacheStore = redisCacheStore
): Promise<CacheLookupResult<T>> {
  const hit = await store.get<T>(key);
  if (hit !== null) {
    return { value: hit, cached: true };
  }

  const fresh = await compute();
  await store.set(key, fresh, ttlSeconds);
  return { value: fresh, cached: false };
}
