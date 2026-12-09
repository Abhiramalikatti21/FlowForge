import { Redis, type RedisOptions } from 'ioredis';
import { env } from '../config/env.js';

let commandClient: Redis | null = null;
let pubClient: Redis | null = null;
let subClient: Redis | null = null;
let redisReady = false;

function buildRedisOptions(): RedisOptions {
  return {
    maxRetriesPerRequest: null,
    lazyConnect: true,
    enableReadyCheck: true,
    retryStrategy(times) {
      if (times > 8) {
        return null;
      }
      return Math.min(times * 250, 2000);
    },
  };
}

/**
 * Initializes Redis clients (command, pub, sub) if REDIS_URL is configured.
 * Falls back gracefully to in-memory mode if Redis is unavailable in local dev.
 */
export async function initRedis(
  redisUrl: string = env.redisUrl
): Promise<boolean> {
  const url = redisUrl.trim();
  if (!url) {
    redisReady = false;
    return false;
  }

  const opts = buildRedisOptions();
  const cmd = new Redis(url, opts);
  const pub = new Redis(url, opts);
  const sub = new Redis(url, opts);

  const attachErrorLogger = (label: string, client: Redis) => {
    client.on('error', (err) => {
      if (redisReady) {
        console.warn(`Redis (${label}) error:`, err.message);
      }
    });
  };

  attachErrorLogger('cmd', cmd);
  attachErrorLogger('pub', pub);
  attachErrorLogger('sub', sub);

  try {
    await Promise.all([cmd.connect(), pub.connect(), sub.connect()]);
    await cmd.ping();
    commandClient = cmd;
    pubClient = pub;
    subClient = sub;
    redisReady = true;
    console.log('Connected to Redis for queue, pub/sub, caching, and rate limiting.');
    return true;
  } catch (err) {
    console.warn(
      `Redis unavailable at "${url}", running with in-memory fallback:`,
      err instanceof Error ? err.message : String(err)
    );
    cmd.disconnect();
    pub.disconnect();
    sub.disconnect();
    commandClient = null;
    pubClient = null;
    subClient = null;
    redisReady = false;
    return false;
  }
}

export function isRedisReady(): boolean {
  return redisReady && commandClient !== null;
}

export function getRedisClient(): Redis | null {
  return redisReady ? commandClient : null;
}

export function getRedisPubClient(): Redis | null {
  return redisReady ? pubClient : null;
}

export function getRedisSubClient(): Redis | null {
  return redisReady ? subClient : null;
}

export function createBullMqConnection(): Redis | null {
  if (!redisReady || !env.redisUrl.trim()) {
    return null;
  }
  return new Redis(env.redisUrl.trim(), {
    maxRetriesPerRequest: null,
  });
}

export async function pingRedis(): Promise<'connected' | 'disabled' | 'disconnected'> {
  if (!env.redisUrl.trim()) {
    return 'disabled';
  }
  if (!commandClient || !redisReady) {
    return 'disconnected';
  }
  try {
    const res = await commandClient.ping();
    return res === 'PONG' ? 'connected' : 'disconnected';
  } catch {
    return 'disconnected';
  }
}

export async function closeRedis(): Promise<void> {
  redisReady = false;
  const clients = [commandClient, pubClient, subClient].filter(
    (c): c is Redis => c !== null
  );
  commandClient = null;
  pubClient = null;
  subClient = null;
  await Promise.allSettled(clients.map((c) => c.quit()));
}
