import { createHash } from 'node:crypto';
import type { NodeType, TokenUsage, WorkflowNodeData } from '@flowforge/shared';
import { redisCacheStore } from '../redis/cache.js';

export interface CachedNodePayload {
  output: string;
  tokenUsage?: TokenUsage;
}

interface MemoryEntry {
  value: CachedNodePayload;
  expiresAt: number;
}

const DEFAULT_TTL_MS = 10 * 60 * 1000; // 10 minutes
const DEFAULT_MAX_ENTRIES = 200;

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value !== null && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = canonicalize((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

export const CACHEABLE_NODE_TYPES = new Set<NodeType>([
  'llm_generate',
  'extractor',
  'http_fetch',
]);

/**
 * Bounded LRU + TTL cache (10m TTL, max 200 entries) keyed by SHA-256 of
 * (nodeType, resolvedModel, resolvedConfig, directInput), backed by Redis when connected.
 */
export class NodeOutputCache {
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly store = new Map<string, MemoryEntry>();

  constructor(ttlMs = DEFAULT_TTL_MS, maxEntries = DEFAULT_MAX_ENTRIES) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
  }

  public computeKey(
    nodeType: NodeType,
    config: WorkflowNodeData,
    directInput: string,
    resolvedModel?: string
  ): string {
    const { skipCache: _skip, ...cacheConfig } = config;
    const canonical = canonicalize({
      nodeType,
      resolvedModel: resolvedModel ?? null,
      config: cacheConfig,
      directInput,
    });
    const digest = createHash('sha256')
      .update(JSON.stringify(canonical))
      .digest('hex');
    return `flowforge:nodecache:${digest}`;
  }

  public async get(key: string): Promise<CachedNodePayload | null> {
    const entry = this.store.get(key);
    if (entry) {
      if (Date.now() < entry.expiresAt) {
        // Refresh LRU order
        this.store.delete(key);
        this.store.set(key, entry);
        return entry.value;
      }
      this.store.delete(key);
    }

    const redisHit = await redisCacheStore.get<CachedNodePayload>(key);
    if (redisHit) {
      this.setMemory(key, redisHit);
      return redisHit;
    }

    return null;
  }

  public async set(key: string, value: CachedNodePayload): Promise<void> {
    this.setMemory(key, value);
    await redisCacheStore.set(key, value, Math.ceil(this.ttlMs / 1000));
  }

  private setMemory(key: string, value: CachedNodePayload): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }

    this.store.set(key, {
      value,
      expiresAt: Date.now() + this.ttlMs,
    });
  }

  public clear(): void {
    this.store.clear();
  }

  public get size(): number {
    return this.store.size;
  }
}

export const defaultNodeOutputCache = new NodeOutputCache();
