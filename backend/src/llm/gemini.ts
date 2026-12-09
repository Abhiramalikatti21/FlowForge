import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env.js';
import type { LLMGenerateRequest, LLMProvider } from './provider.js';

export class GeminiProvider implements LLMProvider {
  public readonly name = 'gemini';
  private readonly apiKey: string;
  private readonly defaultModel: string;
  private client: GoogleGenAI | null = null;

  constructor(
    apiKey: string = env.geminiApiKey,
    defaultModel: string = env.geminiModel
  ) {
    this.apiKey = apiKey.trim();
    this.defaultModel = defaultModel;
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
}
