import 'dotenv/config';

export interface EnvConfig {
  port: number;
  host: string;
  databaseUrl: string;
  corsOrigin: string;
  geminiApiKey: string;
  geminiModel: string;
}

export const env: EnvConfig = {
  port: Number(process.env.PORT ?? 3001),
  host: process.env.HOST ?? '0.0.0.0',
  databaseUrl:
    process.env.DATABASE_URL ??
    'postgresql://flowforge:flowforge_secret@localhost:5432/flowforge',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  geminiApiKey: process.env.GEMINI_API_KEY ?? '',
  geminiModel: process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite',
};
