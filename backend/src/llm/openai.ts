import { env } from '../config/env.js';
import type {
  LLMGenerateRequest,
  LLMGenerateResult,
  LLMProvider,
} from './provider.js';

interface OpenAIChatResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
  error?: {
    message?: string;
  };
}

interface OpenAIEmbeddingsResponse {
  data?: Array<{
    index: number;
    embedding: number[];
  }>;
  error?: {
    message?: string;
  };
}

export class OpenAIProvider implements LLMProvider {
  public readonly name = 'openai';
  private readonly apiKey: string;
  private readonly defaultModel: string;
  private readonly defaultEmbeddingModel: string;
  private readonly baseUrl: string;

  constructor(
    apiKey: string = env.openaiApiKey,
    defaultModel: string = env.openaiModel,
    baseUrl: string = env.openaiBaseUrl,
    defaultEmbeddingModel: string = env.openaiEmbeddingModel
  ) {
    this.apiKey = apiKey.trim();
    this.defaultModel = defaultModel;
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.defaultEmbeddingModel = defaultEmbeddingModel;
  }

  private assertKey(): void {
    if (!this.apiKey || this.apiKey === 'your_openai_api_key_here') {
      throw new Error(
        'OPENAI_API_KEY is missing or unconfigured. Add a valid OPENAI_API_KEY to your environment and restart the backend.'
      );
    }
  }

  async generate(request: LLMGenerateRequest): Promise<string> {
    const res = await this.generateWithUsage(request);
    return res.text;
  }

  async generateWithUsage(
    request: LLMGenerateRequest
  ): Promise<LLMGenerateResult> {
    this.assertKey();

    const model = request.model?.trim() || this.defaultModel;
    const messages: Array<{ role: 'system' | 'user'; content: string }> = [];

    if (request.systemInstruction?.trim()) {
      messages.push({
        role: 'system',
        content: request.systemInstruction.trim(),
      });
    }
    messages.push({
      role: 'user',
      content: request.prompt,
    });

    const body: Record<string, unknown> = {
      model,
      messages,
      temperature:
        typeof request.temperature === 'number' ? request.temperature : 0.4,
    };

    if (request.responseMimeType === 'application/json') {
      body.response_format = { type: 'json_object' };
    }

    const timeoutSignal = AbortSignal.timeout(30_000);
    const signal = request.signal
      ? AbortSignal.any([request.signal, timeoutSignal])
      : timeoutSignal;

    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify(body),
      signal,
    });

    const payload = (await response.json()) as OpenAIChatResponse;
    if (!response.ok) {
      throw new Error(
        `OpenAI API error (${response.status}): ${
          payload.error?.message || response.statusText
        }`
      );
    }

    const text = payload.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new Error('OpenAI API returned an empty response.');
    }

    const usage = payload.usage
      ? {
          promptTokens: payload.usage.prompt_tokens ?? 0,
          completionTokens: payload.usage.completion_tokens ?? 0,
          totalTokens:
            payload.usage.total_tokens ??
            (payload.usage.prompt_tokens ?? 0) +
              (payload.usage.completion_tokens ?? 0),
          model,
        }
      : undefined;

    return { text, usage };
  }

  async embed(texts: string[], model?: string): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }
    this.assertKey();

    const response = await fetch(`${this.baseUrl}/embeddings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: model?.trim() || this.defaultEmbeddingModel,
        input: texts,
      }),
      signal: AbortSignal.timeout(30_000),
    });

    const payload = (await response.json()) as OpenAIEmbeddingsResponse;
    if (!response.ok) {
      throw new Error(
        `OpenAI Embeddings error (${response.status}): ${
          payload.error?.message || response.statusText
        }`
      );
    }

    const sorted = [...(payload.data ?? [])].sort((a, b) => a.index - b.index);
    if (sorted.length !== texts.length) {
      throw new Error('OpenAI Embeddings returned unexpected vector count.');
    }
    return sorted.map((item) => item.embedding);
  }
}
