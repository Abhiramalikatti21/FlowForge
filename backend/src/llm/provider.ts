export interface LLMGenerateRequest {
  prompt: string;
  systemInstruction?: string;
  temperature?: number;
  model?: string;
  responseMimeType?: string;
}

/**
 * Provider-agnostic LLM interface so Gemini can be swapped for OpenAI or other providers cleanly.
 */
export interface LLMProvider {
  readonly name: string;
  generate(request: LLMGenerateRequest): Promise<string>;
  embed(texts: string[], model?: string): Promise<number[][]>;
}
