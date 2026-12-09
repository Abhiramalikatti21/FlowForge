import type { TokenUsage } from '@flowforge/shared';

export interface LLMGenerateRequest {
  prompt: string;
  systemInstruction?: string;
  temperature?: number;
  model?: string;
  fallbackModels?: string[];
  responseMimeType?: string;
  signal?: AbortSignal;
}

export interface LLMGenerateResult {
  text: string;
  usage?: TokenUsage;
}

/**
 * Provider-agnostic LLM interface so Gemini can be swapped for OpenAI or other providers cleanly.
 */
export interface LLMProvider {
  readonly name: string;
  generate(request: LLMGenerateRequest): Promise<string>;
  generateWithUsage?(request: LLMGenerateRequest): Promise<LLMGenerateResult>;
  embed(texts: string[], model?: string): Promise<number[][]>;
}
