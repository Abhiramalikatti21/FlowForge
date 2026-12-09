import { env } from '../config/env.js';
import { GeminiProvider } from './gemini.js';
import { OpenAIProvider } from './openai.js';
import type { LLMProvider } from './provider.js';

export function createLLMProvider(
  providerName: string = env.llmProvider
): LLMProvider {
  switch (providerName.trim().toLowerCase()) {
    case 'openai':
      return new OpenAIProvider();
    case 'gemini':
    default:
      return new GeminiProvider();
  }
}
