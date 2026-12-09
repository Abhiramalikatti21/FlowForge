import { getRedisClient } from './client.js';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Redis-backed fixed-window rate limiter for workflow run triggers.
 * Allows requests cleanly if Redis is not connected.
 */
export async function checkRateLimit(
  identifier: string,
  maxRequests = 30,
  windowSeconds = 60
): Promise<RateLimitResult> {
  const client = getRedisClient();
  if (!client) {
    return {
      allowed: true,
      remaining: maxRequests,
      retryAfterSeconds: 0,
    };
  }

  const bucket = Math.floor(Date.now() / (windowSeconds * 1000));
  const key = `flowforge:ratelimit:run:${identifier}:${bucket}`;

  try {
    const count = await client.incr(key);
    if (count === 1) {
      await client.expire(key, windowSeconds);
    }
    const ttl = await client.ttl(key);
    return {
      allowed: count <= maxRequests,
      remaining: Math.max(0, maxRequests - count),
      retryAfterSeconds: ttl > 0 ? ttl : windowSeconds,
    };
  } catch {
    return {
      allowed: true,
      remaining: maxRequests,
      retryAfterSeconds: 0,
    };
  }
}
