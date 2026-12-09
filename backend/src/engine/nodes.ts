import type {
  ExtractorNodeData,
  HttpFetchNodeData,
  LlmGenerateNodeData,
} from '@flowforge/shared';
import type { LLMProvider } from '../llm/provider.js';
import type { NodeExecutorMap } from './executor.js';
import { createRagNodeExecutors } from './ragNodes.js';
import { createSecurityNodeExecutors } from './securityNodes.js';

const MAX_FETCH_TEXT_LENGTH = 25_000;
const FETCH_TIMEOUT_MS = 15_000;

function stripHtmlToPlainText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanJsonFences(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

export function createNodeExecutors(llmProvider: LLMProvider): NodeExecutorMap {
  return {
    ...createSecurityNodeExecutors(),
    ...createRagNodeExecutors(llmProvider),
    http_fetch: async ({ resolvedData }) => {
      const data = resolvedData as HttpFetchNodeData;
      const targetUrl = (data.url ?? '').trim();

      if (!targetUrl) {
        throw new Error('HTTP Fetch node requires a non-empty URL.');
      }

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(targetUrl);
      } catch {
        throw new Error(`Invalid URL in HTTP Fetch node: "${targetUrl}"`);
      }

      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        throw new Error(
          `Unsupported protocol "${parsedUrl.protocol}" in HTTP Fetch node. Use http:// or https://.`
        );
      }

      const method = data.method === 'POST' ? 'POST' : 'GET';
      const headers: Record<string, string> = {
        'User-Agent': 'FlowForge/0.1 (+https://github.com/flowforge)',
        ...(data.headers ?? {}),
      };

      const init: RequestInit = {
        method,
        headers,
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      };

      if (method === 'POST' && data.body !== undefined && data.body !== '') {
        init.body = data.body;
        if (!headers['Content-Type'] && !headers['content-type']) {
          headers['Content-Type'] = 'application/json';
        }
      }

      const response = await fetch(parsedUrl.toString(), init);
      const rawText = await response.text();

      if (!response.ok) {
        throw new Error(
          `HTTP ${response.status} ${response.statusText} from ${parsedUrl.toString()}: ${rawText.slice(0, 300)}`
        );
      }

      const contentType = response.headers.get('content-type') ?? '';
      if (contentType.includes('application/json')) {
        try {
          const parsed = JSON.parse(rawText);
          return {
            output: JSON.stringify(parsed, null, 2).slice(0, MAX_FETCH_TEXT_LENGTH),
          };
        } catch {
          return { output: rawText.slice(0, MAX_FETCH_TEXT_LENGTH) };
        }
      }

      if (
        contentType.includes('text/html') ||
        /<html|<body|<article/i.test(rawText)
      ) {
        return {
          output: stripHtmlToPlainText(rawText).slice(0, MAX_FETCH_TEXT_LENGTH),
        };
      }

      return { output: rawText.slice(0, MAX_FETCH_TEXT_LENGTH) };
    },

    llm_generate: async ({ resolvedData, directInput }) => {
      const data = resolvedData as LlmGenerateNodeData;
      const prompt = (data.promptTemplate ?? '').trim() || directInput;
      if (!prompt) {
        throw new Error('LLM Generate node requires a prompt or upstream input.');
      }

      const output = await llmProvider.generate({
        prompt,
        systemInstruction: data.systemInstruction,
        temperature: data.temperature,
        model: data.model,
      });

      return { output };
    },

    extractor: async ({ resolvedData, directInput }) => {
      const data = resolvedData as ExtractorNodeData;
      const sourceText = directInput.trim();
      if (!sourceText) {
        throw new Error(
          'Structured Extractor node received empty upstream input.'
        );
      }

      const fields = (data.fields ?? '').trim() || 'key_points';
      const extraInstructions = (data.instructions ?? '').trim();

      if (data.mode === 'json') {
        const systemInstruction =
          'You are a precise data extraction assistant. Return ONLY valid JSON with no markdown commentary.';
        const prompt = [
          `Extract the following fields as a JSON object: ${fields}.`,
          extraInstructions ? `Additional instructions: ${extraInstructions}` : '',
          `Source text:\n"""\n${sourceText}\n"""`,
        ]
          .filter(Boolean)
          .join('\n\n');

        const raw = await llmProvider.generate({
          prompt,
          systemInstruction,
          temperature: 0.1,
          model: data.model,
          responseMimeType: 'application/json',
        });

        const cleaned = cleanJsonFences(raw);
        try {
          const parsed = JSON.parse(cleaned);
          return { output: JSON.stringify(parsed, null, 2) };
        } catch {
          return { output: cleaned };
        }
      }

      const systemInstruction =
        'You are a precise summarization and extraction assistant. Output concise, scannable Markdown bullet points.';
      const prompt = [
        `Extract concise bullet points covering: ${fields}.`,
        extraInstructions ? `Additional instructions: ${extraInstructions}` : '',
        `Source text:\n"""\n${sourceText}\n"""`,
      ]
        .filter(Boolean)
        .join('\n\n');

      const output = await llmProvider.generate({
        prompt,
        systemInstruction,
        temperature: 0.2,
        model: data.model,
      });

      return { output };
    },
  };
}
