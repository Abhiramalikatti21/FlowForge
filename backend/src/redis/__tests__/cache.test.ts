import { describe, expect, it, vi } from 'vitest';
import type { WorkflowGraph } from '@flowforge/shared';
import { executeWorkflowGraph } from '../../engine/executor.js';
import { CachedLLMProvider } from '../../llm/cached.js';
import type { LLMProvider } from '../../llm/provider.js';
import { buildCacheKey, cacheGetOrCompute, type CacheStore } from '../cache.js';

function createMemoryCache(): CacheStore {
  const map = new Map<string, string>();
  return {
    async get<T>(key: string): Promise<T | null> {
      const raw = map.get(key);
      return raw ? (JSON.parse(raw) as T) : null;
    },
    async set<T>(key: string, value: T): Promise<void> {
      map.set(key, JSON.stringify(value));
    },
  };
}

describe('Redis Cache Layer, CachedLLMProvider & Run Cancellation', () => {
  it('returns cached=false on miss and cached=true on subsequent hit', async () => {
    const store = createMemoryCache();
    const compute = vi.fn().mockResolvedValue({ host: 'github.com', grade: 'A' });
    const key = buildCacheKey('ssl', ['github.com', 443]);

    const first = await cacheGetOrCompute(key, 300, compute, store);
    expect(first.cached).toBe(false);
    expect(first.value.host).toBe('github.com');

    const second = await cacheGetOrCompute(key, 300, compute, store);
    expect(second.cached).toBe(true);
    expect(second.value.grade).toBe('A');
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it('caches per-text embeddings in CachedLLMProvider and only embeds cache misses', async () => {
    const store = createMemoryCache();
    const embedMock = vi.fn(async (texts: string[]) =>
      texts.map((t) => [t.length, 1])
    );

    const inner: LLMProvider = {
      name: 'mock',
      generate: vi.fn().mockResolvedValue('ok'),
      embed: embedMock,
    };

    const cached = new CachedLLMProvider(inner, store);

    const first = await cached.embed(['alpha', 'beta']);
    expect(first).toEqual([
      [5, 1],
      [4, 1],
    ]);
    expect(embedMock).toHaveBeenCalledTimes(1);

    // 'alpha' should hit cache; only 'gamma' should be sent to inner.embed
    const second = await cached.embed(['alpha', 'gamma']);
    expect(second).toEqual([
      [5, 1],
      [5, 1],
    ]);
    expect(embedMock).toHaveBeenCalledTimes(2);
    expect(embedMock).toHaveBeenLastCalledWith(['gamma'], undefined);
  });

  it('aborts DAG execution cleanly when AbortSignal is triggered', async () => {
    const controller = new AbortController();
    const graph: WorkflowGraph = {
      nodes: [
        { id: 'n1', type: 'input', position: { x: 0, y: 0 }, data: { label: 'In', value: 'x' } },
        { id: 'n2', type: 'output', position: { x: 200, y: 0 }, data: { label: 'Out' } },
      ],
      edges: [{ id: 'e1', source: 'n1', target: 'n2' }],
    };

    controller.abort();
    const res = await executeWorkflowGraph({
      runId: 'run-cancel-1',
      graph,
      signal: controller.signal,
    });

    expect(res.status).toBe('failed');
    expect(res.nodeLogs[0]?.error).toMatch(/cancelled/i);
    expect(res.outputs['n2']).toBeUndefined();
  });
});
