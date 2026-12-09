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

    const executors = createNodeExecutors(mockLlm);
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
});
