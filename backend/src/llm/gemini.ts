import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env.js';
import type { LLMGenerateRequest, LLMProvider } from './provider.js';

export class GeminiProvider implements LLMProvider {
  public readonly name = 'gemini';
  private readonly apiKey: string;
  private readonly defaultModel: string;
  private readonly defaultEmbeddingModel: string;
  private client: GoogleGenAI | null = null;

  constructor(
    apiKey: string = env.geminiApiKey,
    defaultModel: string = env.geminiModel,
    defaultEmbeddingModel: string = env.geminiEmbeddingModel
  ) {
    this.apiKey = apiKey.trim();
    this.defaultModel = defaultModel;
    this.defaultEmbeddingModel = defaultEmbeddingModel;
  }

  private getClient(): GoogleGenAI {
    if (!this.apiKey || this.apiKey === 'your_gemini_api_key_here') {
      throw new Error(
        'GEMINI_API_KEY is missing or unconfigured. Add a valid GEMINI_API_KEY to your environment and restart the backend.'
      );
    }
    if (!this.client) {
      this.client = new GoogleGenAI({ apiKey: this.apiKey });
    }
    return this.client;
  }

  async generate(request: LLMGenerateRequest): Promise<string> {
    const ai = this.getClient();
    const model = request.model?.trim() || this.defaultModel;

    const response = await ai.models.generateContent({
      model,
      contents: request.prompt,
      config: {
        systemInstruction: request.systemInstruction?.trim() || undefined,
        temperature:
          typeof request.temperature === 'number'
            ? request.temperature
            : 0.4,
        responseMimeType: request.responseMimeType,
      },
    });

    const text = response.text?.trim();
    if (!text) {
      throw new Error('Gemini API returned an empty response.');
    }
    return text;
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
        // Only try fallback model on 404 / model-not-found errors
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
