import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env.js';
import type {
  LLMGenerateRequest,
  LLMGenerateResult,
  LLMProvider,
} from './provider.js';

export type GenAIClientLike = Pick<GoogleGenAI, 'models'>;

function isFallbackEligibleError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /\b(429|503|404)\b|RESOURCE_EXHAUSTED|UNAVAILABLE|NOT_FOUND|quota|overloaded/i.test(
    msg
  );
}

export class GeminiProvider implements LLMProvider {
  public readonly name = 'gemini';
  private readonly apiKey: string;
  private readonly defaultModel: string;
  private readonly defaultFallbackModels: string[];
  private readonly defaultEmbeddingModel: string;
  private client: GenAIClientLike | null;

  constructor(
    apiKey: string = env.geminiApiKey,
    defaultModel: string = env.geminiModel,
    defaultEmbeddingModel: string = env.geminiEmbeddingModel,
    defaultFallbackModels: string[] = env.geminiFallbackModels,
    clientOverride: GenAIClientLike | null = null
  ) {
    this.apiKey = apiKey.trim();
    this.defaultModel = defaultModel;
    this.defaultEmbeddingModel = defaultEmbeddingModel;
    this.defaultFallbackModels = defaultFallbackModels;
    this.client = clientOverride;
  }

  private getClient(): GenAIClientLike {
    if (this.client) {
      return this.client;
    }
    if (!this.apiKey || this.apiKey === 'your_gemini_api_key_here') {
      throw new Error(
        'GEMINI_API_KEY is missing or unconfigured. Add a valid GEMINI_API_KEY to your environment and restart the backend.'
      );
    }
    this.client = new GoogleGenAI({ apiKey: this.apiKey });
    return this.client;
  }

  async generate(request: LLMGenerateRequest): Promise<string> {
    const res = await this.generateWithUsage(request);
    return res.text;
  }

  async generateWithUsage(
    request: LLMGenerateRequest
  ): Promise<LLMGenerateResult> {
    if (request.signal?.aborted) {
      throw new Error('Aborted before LLM call.');
    }
    const ai = this.getClient();
    const primary = request.model?.trim() || this.defaultModel;
    const candidates = Array.from(
      new Set(
        [
          primary,
          ...(request.fallbackModels ?? []),
          ...this.defaultFallbackModels,
        ]
          .map((m) => m.trim())
          .filter(Boolean)
      )
    );

    let lastError: unknown = null;
    for (let idx = 0; idx < candidates.length; idx++) {
      const candidateModel = candidates[idx];
      if (request.signal?.aborted) {
        throw new Error('Run cancelled by user.');
      }

      try {
        const response = await ai.models.generateContent({
          model: candidateModel,
          contents: request.prompt,
          config: {
            systemInstruction: request.systemInstruction?.trim() || undefined,
            temperature:
              typeof request.temperature === 'number'
                ? request.temperature
                : 0.4,
            responseMimeType: request.responseMimeType,
            abortSignal: request.signal,
          },
        });

        const text = response.text?.trim();
        if (!text) {
          throw new Error('Gemini API returned an empty response.');
        }

        const meta = response.usageMetadata;
        const usage = meta
          ? {
              promptTokens: meta.promptTokenCount ?? 0,
              completionTokens: meta.candidatesTokenCount ?? 0,
              totalTokens:
                meta.totalTokenCount ??
                (meta.promptTokenCount ?? 0) + (meta.candidatesTokenCount ?? 0),
              model: candidateModel,
            }
          : {
              promptTokens: 0,
              completionTokens: 0,
              totalTokens: 0,
              model: candidateModel,
            };

        return { text, usage };
      } catch (err) {
        lastError = err;
        const hasNext = idx < candidates.length - 1;
        if (!hasNext || request.signal?.aborted || !isFallbackEligibleError(err)) {
          throw err;
        }
        console.warn(
          `Gemini model "${candidateModel}" failed (${
            err instanceof Error ? err.message : String(err)
          }); falling back to "${candidates[idx + 1]}".`
        );
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('Gemini generation failed.');
  }

  async embed(texts: string[], model?: string): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }

    const ai = this.getClient();
    const primary = model?.trim() || this.defaultEmbeddingModel;
    const candidates = Array.from(
      new Set([primary, 'gemini-embedding-001', 'text-embedding-004'])
    );

    let lastError: unknown = null;
    for (const candidateModel of candidates) {
      try {
        const response = await ai.models.embedContent({
          model: candidateModel,
          contents: texts,
        });
        const vectors = (response.embeddings ?? []).map(
          (item) => item.values ?? []
        );
        if (vectors.length !== texts.length || vectors.some((v) => v.length === 0)) {
          throw new Error(
            `Gemini embedding model "${candidateModel}" returned incomplete vectors.`
          );
        }
        return vectors;
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (!/404|not found/i.test(msg)) {
          throw err;
        }
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('Gemini embedding failed.');
  }
}
