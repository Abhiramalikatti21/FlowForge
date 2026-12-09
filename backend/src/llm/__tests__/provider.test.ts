import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLLMProvider } from '../factory.js';
import { GeminiProvider } from '../gemini.js';
import { OpenAIProvider } from '../openai.js';

describe('LLM Provider Adapter & Factory', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('selects GeminiProvider or OpenAIProvider via factory', () => {
    expect(createLLMProvider('gemini')).toBeInstanceOf(GeminiProvider);
    expect(createLLMProvider('openai')).toBeInstanceOf(OpenAIProvider);
  });

  it('throws a clear error when OPENAI_API_KEY is missing', async () => {
    const provider = new OpenAIProvider('');
    await expect(provider.generate({ prompt: 'Hello' })).rejects.toThrow(
      /OPENAI_API_KEY/
    );
  });

  it('calls OpenAI chat completions with system prompt and JSON format', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"ok":true}' } }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    );

    const provider = new OpenAIProvider(
      'sk-test',
      'gpt-4o-mini',
      'https://api.openai.com/v1'
    );

    const output = await provider.generate({
      prompt: 'Extract ok',
      systemInstruction: 'Return JSON only',
      temperature: 0.2,
      responseMimeType: 'application/json',
    });

    expect(output).toBe('{"ok":true}');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    const body = JSON.parse(String(init?.body));
    expect(body.model).toBe('gpt-4o-mini');
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(body.messages).toEqual([
      { role: 'system', content: 'Return JSON only' },
      { role: 'user', content: 'Extract ok' },
    ]);
  });

  it('automatically falls back to the next Gemini model on 429/503/404 errors', async () => {
    const generateContentMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('429 RESOURCE_EXHAUSTED'))
      .mockRejectedValueOnce(new Error('404 NOT_FOUND'))
      .mockResolvedValueOnce({
        text: 'Fallback succeeded!',
        usageMetadata: {
          promptTokenCount: 10,
          candidatesTokenCount: 5,
          totalTokenCount: 15,
        },
      });

    const provider = new GeminiProvider(
      'test-key',
      'gemini-4-hydrogen',
      'gemini-embedding-001',
      ['gemini-3.8-flash', 'gemini-3.5-flash-lite'],
      {
        models: {
          generateContent: generateContentMock,
        },
      } as unknown as ConstructorParameters<typeof GeminiProvider>[4]
    );

    const result = await provider.generateWithUsage({ prompt: 'Hello' });
    expect(result.text).toBe('Fallback succeeded!');
    expect(result.usage?.model).toBe('gemini-3.5-flash-lite');
    expect(result.usage?.totalTokens).toBe(15);
    expect(generateContentMock).toHaveBeenCalledTimes(3);
  });
});
