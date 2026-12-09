import {
  buildCacheKey,
  redisCacheStore,
  type CacheStore,
} from '../redis/cache.js';
import type {
  LLMGenerateRequest,
  LLMGenerateResult,
  LLMProvider,
} from './provider.js';

const EMBEDDING_CACHE_TTL_SECONDS = 3600;

/**
 * Decorator that caches per-text embeddings in Redis to eliminate redundant
 * embedding API calls across repeated RAG ingest/retrieve runs.
 */
export class CachedLLMProvider implements LLMProvider {
  public readonly name: string;
  private readonly inner: LLMProvider;
  private readonly store: CacheStore;

  constructor(inner: LLMProvider, store: CacheStore = redisCacheStore) {
    this.inner = inner;
    this.name = inner.name;
    this.store = store;
  }

  generate(request: LLMGenerateRequest): Promise<string> {
    return this.inner.generate(request);
  }

  async generateWithUsage(
    request: LLMGenerateRequest
  ): Promise<LLMGenerateResult> {
    if (this.inner.generateWithUsage) {
      return this.inner.generateWithUsage(request);
    }
    return { text: await this.inner.generate(request) };
  }

  async embed(texts: string[], model?: string): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }

    const results: Array<number[] | null> = new Array(texts.length).fill(null);
    const missingTexts: string[] = [];
    const missingIndices: number[] = [];

    for (let i = 0; i < texts.length; i++) {
      const key = buildCacheKey('embed', [this.inner.name, model ?? '', texts[i]]);
      const cached = await this.store.get<number[]>(key);
      if (cached && cached.length > 0) {
        results[i] = cached;
      } else {
        missingTexts.push(texts[i]);
        missingIndices.push(i);
      }
    }

    if (missingTexts.length > 0) {
      const computed = await this.inner.embed(missingTexts, model);
      for (let j = 0; j < missingIndices.length; j++) {
        const idx = missingIndices[j];
        const vec = computed[j] ?? [];
        results[idx] = vec;
        if (vec.length > 0) {
          const key = buildCacheKey('embed', [
            this.inner.name,
            model ?? '',
            texts[idx],
          ]);
          await this.store.set(key, vec, EMBEDDING_CACHE_TTL_SECONDS);
        }
      }
    }

    return results.map((vec) => vec ?? []);
  }
}
