import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorkflowGraph } from '@flowforge/shared';
import { executeWorkflowGraph } from '../executor.js';
import { createNodeExecutors } from '../nodes.js';
import type { LLMProvider } from '../../llm/provider.js';
import { GeminiProvider } from '../../llm/gemini.js';

describe('Node Executors & LLM Adapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('strips HTML tags cleanly in http_fetch and passes text to extractor', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        '<html><head><style>body{color:red}</style></head><body><h1>FlowForge</h1><p>DAG AI Platform</p><script>alert(1)</script></body></html>',
        {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        }
      )
    );

    const mockLlm: LLMProvider = {
      name: 'mock',
      generate: vi.fn().mockResolvedValue('{"title":"FlowForge","topic":"DAG AI Platform"}'),
      embed: vi.fn().mockResolvedValue([]),
    };

    const executors = createNodeExecutors(mockLlm, {
      dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
    });
    const graph: WorkflowGraph = {
      nodes: [
        {
          id: 'in',
          type: 'input',
          position: { x: 0, y: 0 },
          data: { label: 'URL', value: 'https://example.com/article' },
        },
        {
          id: 'fetch',
          type: 'http_fetch',
          position: { x: 200, y: 0 },
          data: { label: 'Fetch', url: '{{input}}', method: 'GET' },
        },
        {
          id: 'extract',
          type: 'extractor',
          position: { x: 400, y: 0 },
          data: {
            label: 'Extract',
            mode: 'json',
            fields: 'title, topic',
          },
        },
        {
          id: 'out',
          type: 'output',
          position: { x: 600, y: 0 },
          data: { label: 'Out', format: 'json' },
        },
      ],
      edges: [
        { id: 'e1', source: 'in', target: 'fetch' },
        { id: 'e2', source: 'fetch', target: 'extract' },
        { id: 'e3', source: 'extract', target: 'out' },
      ],
    };

    const result = await executeWorkflowGraph({
      runId: 'run-nodes-1',
      graph,
      executors,
    });

    expect(result.status).toBe('completed');
    expect(result.outputs['fetch']).toBe('FlowForge DAG AI Platform');
    expect(JSON.parse(result.outputs['out'])).toEqual({
      title: 'FlowForge',
      topic: 'DAG AI Platform',
    });
  });

  it('throws a clear error when GEMINI_API_KEY is missing', async () => {
    const provider = new GeminiProvider('');
    await expect(
      provider.generate({ prompt: 'Hello' })
    ).rejects.toThrow(/GEMINI_API_KEY/);
  });

  it('rejects private, metadata, and internal Docker URLs in http_fetch and webhook_notify (SSRF)', async () => {
    const mockLlm: LLMProvider = {
      name: 'mock',
      generate: vi.fn().mockResolvedValue('ok'),
      embed: vi.fn().mockResolvedValue([]),
    };
    const executors = createNodeExecutors(mockLlm);

    const blockedUrls = [
      'http://localhost:3001/health',
      'http://127.0.0.1:5432',
      'http://[::1]:3001',
      'http://169.254.169.254/latest/meta-data/',
      'http://10.0.0.5/internal',
      'http://172.16.0.10/admin',
      'http://192.168.1.1/router',
      'http://postgres:5432',
      'http://backend:3001/api/workflows',
    ];

    for (const url of blockedUrls) {
      const fetchRes = await executeWorkflowGraph({
        runId: `ssrf-fetch-${url}`,
        graph: {
          nodes: [
            {
              id: 'fetch',
              type: 'http_fetch',
              position: { x: 0, y: 0 },
              data: { label: 'Fetch', url, method: 'GET' },
            },
          ],
          edges: [],
        },
        executors,
      });
      expect(fetchRes.status).toBe('failed');
      expect(fetchRes.nodeLogs[0]?.error).toMatch(/SSRF protection blocked/i);

      const hookRes = await executeWorkflowGraph({
        runId: `ssrf-hook-${url}`,
        graph: {
          nodes: [
            {
              id: 'hook',
              type: 'webhook_notify',
              position: { x: 0, y: 0 },
              data: {
                label: 'Webhook',
                webhookUrl: url,
                messageTemplate: 'alert',
              },
            },
          ],
          edges: [],
        },
        executors,
      });
      expect(hookRes.status).toBe('failed');
      expect(hookRes.nodeLogs[0]?.error).toMatch(/SSRF protection blocked/i);
    }
  });
});
