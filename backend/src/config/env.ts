import 'dotenv/config';

export interface EnvConfig {
  port: number;
  host: string;
  databaseUrl: string;
  redisUrl: string;
  cacheTtlSeconds: number;
  allowPrivateUrls: boolean;
  corsOrigin: string;
  llmProvider: 'gemini' | 'openai';
  geminiApiKey: string;
  geminiModel: string;
  geminiFallbackModels: string[];
  geminiEmbeddingModel: string;
  openaiApiKey: string;
  openaiModel: string;
  openaiEmbeddingModel: string;
  openaiBaseUrl: string;
}

export const env: EnvConfig = {
  port: Number(process.env.PORT) || 3001,
  host: process.env.HOST || '0.0.0.0',
  databaseUrl:
    process.env.DATABASE_URL ??
    'postgresql://flowforge:flowforge_secret@localhost:5432/flowforge',
  redisUrl: process.env.REDIS_URL ?? '',
  cacheTtlSeconds: Number(process.env.CACHE_TTL_SECONDS ?? 300),
  allowPrivateUrls: process.env.ALLOW_PRIVATE_URLS === 'true',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  llmProvider:
    process.env.LLM_PROVIDER?.toLowerCase() === 'openai' ? 'openai' : 'gemini',
  geminiApiKey: process.env.GEMINI_API_KEY ?? '',
  geminiModel: process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite',
  geminiFallbackModels: (
    process.env.GEMINI_FALLBACK_MODELS ??
    'gemini-3.5-flash-lite,gemini-3.8-flash'
  )
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean),
  geminiEmbeddingModel:
    process.env.GEMINI_EMBEDDING_MODEL ?? 'gemini-embedding-001',
  openaiApiKey: process.env.OPENAI_API_KEY ?? '',
  openaiModel: process.env.OPENAI_MODEL ?? 'gpt-4o-mini',
  openaiEmbeddingModel:
    process.env.OPENAI_EMBEDDING_MODEL ?? 'text-embedding-3-small',
  openaiBaseUrl: process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1',
};
