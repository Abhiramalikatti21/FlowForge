import { env } from '../config/env.js';
import { CachedLLMProvider } from './cached.js';
import { GeminiProvider } from './gemini.js';
import { OpenAIProvider } from './openai.js';
import type { LLMProvider } from './provider.js';

export function createLLMProvider(
  providerName: string = env.llmProvider,
  options: { useCache?: boolean } = {}
): LLMProvider {
  const base: LLMProvider =
    providerName.trim().toLowerCase() === 'openai'
      ? new OpenAIProvider()
      : new GeminiProvider();

  return options.useCache ? new CachedLLMProvider(base) : base;
}
