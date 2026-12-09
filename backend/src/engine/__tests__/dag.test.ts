import { describe, expect, it } from 'vitest';
import type {
  ConditionNodeData,
  LlmGenerateNodeData,
  WorkflowGraph,
  WsExecutionEvent,
} from '@flowforge/shared';
import { validateAndSortGraph } from '../dag.js';
import { evaluateCondition } from '../condition.js';
import { CycleDetectedError, GraphValidationError } from '../errors.js';
import { executeWorkflowGraph, type NodeExecutorMap } from '../executor.js';
import { interpolateConfig, interpolateString } from '../interpolation.js';
import { NodeOutputCache } from '../nodeCache.js';
import { SsrfBlockedError } from '../../security/ssrf.js';

describe('DAG Validation & Topological Sort (Kahn)', () => {
  it('computes topological order for a linear chain', () => {
    const graph: WorkflowGraph = {
      nodes: [
        {
          id: 'n3',
          type: 'output',
          position: { x: 400, y: 0 },
          data: { label: 'Output' },
        },
        {
          id: 'n1',
          type: 'input',
          position: { x: 0, y: 0 },
          data: { label: 'Input', value: 'hello' },
        },
        {
          id: 'n2',
          type: 'llm_generate',
          position: { x: 200, y: 0 },
          data: { label: 'LLM', promptTemplate: '{{input}}' },
        },
      ],
      edges: [
        { id: 'e1', source: 'n1', target: 'n2' },
        { id: 'e2', source: 'n2', target: 'n3' },
      ],
    };

    const sorted = validateAndSortGraph(graph);
    expect(sorted.orderedNodeIds).toEqual(['n1', 'n2', 'n3']);
  });

  it('detects a multi-node cycle and throws CycleDetectedError with status 400', () => {
    const cyclicGraph: WorkflowGraph = {
      nodes: [
        { id: 'a', type: 'input', position: { x: 0, y: 0 }, data: { label: 'A', value: 'x' } },
        { id: 'b', type: 'llm_generate', position: { x: 100, y: 0 }, data: { label: 'B', promptTemplate: '{{input}}' } },
        { id: 'c', type: 'llm_generate', position: { x: 200, y: 0 }, data: { label: 'C', promptTemplate: '{{input}}' } },
      ],
      edges: [
        { id: 'e1', source: 'a', target: 'b' },
        { id: 'e2', source: 'b', target: 'c' },
        { id: 'e3', source: 'c', target: 'a' },
      ],
    };

    expect(() => validateAndSortGraph(cyclicGraph)).toThrow(CycleDetectedError);
    try {
      validateAndSortGraph(cyclicGraph);
    } catch (err) {
      expect(err).toBeInstanceOf(CycleDetectedError);
      const cycleErr = err as CycleDetectedError;
      expect(cycleErr.statusCode).toBe(400);
      expect(cycleErr.cycleNodeIds).toEqual(expect.arrayContaining(['a', 'b', 'c']));
    }
  });

  it('detects a self-loop immediately', () => {
    const selfLoopGraph: WorkflowGraph = {
      nodes: [
        { id: 'a', type: 'input', position: { x: 0, y: 0 }, data: { label: 'A', value: 'x' } },
      ],
      edges: [{ id: 'e1', source: 'a', target: 'a' }],
    };

    expect(() => validateAndSortGraph(selfLoopGraph)).toThrow(CycleDetectedError);
  });

  it('rejects edges referencing missing nodes', () => {
    const invalidGraph: WorkflowGraph = {
      nodes: [
        { id: 'a', type: 'input', position: { x: 0, y: 0 }, data: { label: 'A', value: 'x' } },
      ],
      edges: [{ id: 'e1', source: 'a', target: 'missing' }],
    };

    expect(() => validateAndSortGraph(invalidGraph)).toThrow(GraphValidationError);
  });
});

describe('Variable Interpolation', () => {
  it('resolves {{input}} and {{nodeId.output}} placeholders without mutating config', () => {
    const original: LlmGenerateNodeData = {
      label: 'Summarize',
      promptTemplate: 'Original: {{n1.output}} | Previous: {{input}}',
      systemInstruction: 'Stay concise for {{ n1.output }}',
    };

    const resolved = interpolateConfig(
      original,
      { n1: 'Raw Article', n2: 'Cleaned Article' },
      'Cleaned Article'
    );

    expect(resolved.promptTemplate).toBe(
      'Original: Raw Article | Previous: Cleaned Article'
    );
    expect(resolved.systemInstruction).toBe('Stay concise for Raw Article');
    expect(original.promptTemplate).toBe(
      'Original: {{n1.output}} | Previous: {{input}}'
    );
  });

  it('replaces missing node outputs with empty string', () => {
    expect(interpolateString('Value={{unknown.output}}', {}, 'fallback')).toBe(
      'Value='
    );
  });
});

describe('Safe Condition Evaluator', () => {
  it('evaluates contains, not_contains, equals, length_gt, and regex', () => {
    expect(
      evaluateCondition('There is a critical BUG here', {
        label: 'Check',
        operator: 'contains',
        value: 'bug',
      })
    ).toBe(true);

    expect(
      evaluateCondition('There is a critical BUG here', {
        label: 'Check',
        operator: 'contains',
        value: 'bug',
        caseSensitive: true,
      })
    ).toBe(false);

    expect(
      evaluateCondition('All good!', {
        label: 'Check',
        operator: 'not_contains',
        value: 'error',
      })
    ).toBe(true);

    expect(
      evaluateCondition('  APPROVED ', {
        label: 'Check',
        operator: 'equals',
        value: 'approved',
      })
    ).toBe(true);

    expect(
      evaluateCondition('123456', {
        label: 'Check',
        operator: 'length_gt',
        value: '5',
      })
    ).toBe(true);

    expect(
      evaluateCondition('Order #4921 failed', {
        label: 'Check',
        operator: 'regex',
        value: 'Order #\\d+ failed',
      })
    ).toBe(true);
  });
});

describe('DAG Execution Runner', () => {
  it('executes a linear chain with variable interpolation and emits WebSocket events', async () => {
    const graph: WorkflowGraph = {
      nodes: [
        {
          id: 'input_1',
          type: 'input',
          position: { x: 0, y: 0 },
          data: { label: 'Topic', value: 'AI Agents' },
        },
        {
          id: 'llm_1',
          type: 'llm_generate',
          position: { x: 200, y: 0 },
          data: { label: 'Draft', promptTemplate: 'Draft about: {{input}}' },
        },
        {
          id: 'llm_2',
          type: 'llm_generate',
          position: { x: 400, y: 0 },
          data: {
            label: 'Polish',
            promptTemplate: 'Topic={{input_1.output}}; Draft={{input}}',
          },
        },
        {
          id: 'out_1',
          type: 'output',
          position: { x: 600, y: 0 },
          data: { label: 'Result' },
        },
      ],
      edges: [
        { id: 'e1', source: 'input_1', target: 'llm_1' },
        { id: 'e2', source: 'llm_1', target: 'llm_2' },
        { id: 'e3', source: 'llm_2', target: 'out_1' },
      ],
    };

    const executors: NodeExecutorMap = {
      llm_generate: ({ resolvedData }) => {
        const data = resolvedData as LlmGenerateNodeData;
        return { output: `[LLM] ${data.promptTemplate}` };
      },
    };

    const events: WsExecutionEvent[] = [];
    const result = await executeWorkflowGraph({
      runId: 'run-linear-1',
      graph,
      executors,
      onEvent: (event) => events.push(event),
    });

    expect(result.status).toBe('completed');
    expect(result.outputs['out_1']).toBe(
      '[LLM] Topic=AI Agents; Draft=[LLM] Draft about: AI Agents'
    );

    const eventTypes = events.map((e) => e.type);
    expect(eventTypes).toEqual([
      'node:start',
      'node:success',
      'node:start',
      'node:success',
      'node:start',
      'node:success',
      'node:start',
      'node:success',
      'run:complete',
    ]);
  });

  it('routes conditional branching and marks unreached downstream nodes as skipped', async () => {
    const makeFeedbackGraph = (feedbackText: string): WorkflowGraph => ({
      nodes: [
        {
          id: 'fb_in',
          type: 'input',
          position: { x: 0, y: 0 },
          data: { label: 'Feedback', value: feedbackText },
        },
        {
          id: 'cond_1',
          type: 'condition',
          position: { x: 200, y: 0 },
          data: {
            label: 'Bug Check',
            operator: 'regex',
            value: '(bug|error)',
          } satisfies ConditionNodeData,
        },
        {
          id: 'triage_llm',
          type: 'llm_generate',
          position: { x: 400, y: -100 },
          data: { label: 'Bug Triage', promptTemplate: 'Triage: {{input}}' },
        },
        {
          id: 'triage_out',
          type: 'output',
          position: { x: 600, y: -100 },
          data: { label: 'Bug Output' },
        },
        {
          id: 'thanks_llm',
          type: 'llm_generate',
          position: { x: 400, y: 100 },
          data: { label: 'Thank You', promptTemplate: 'Reply: {{input}}' },
        },
        {
          id: 'thanks_out',
          type: 'output',
          position: { x: 600, y: 100 },
          data: { label: 'Thanks Output' },
        },
      ],
      edges: [
        { id: 'e1', source: 'fb_in', target: 'cond_1' },
        { id: 'e2', source: 'cond_1', sourceHandle: 'true', target: 'triage_llm' },
        { id: 'e3', source: 'triage_llm', target: 'triage_out' },
        { id: 'e4', source: 'cond_1', sourceHandle: 'false', target: 'thanks_llm' },
        { id: 'e5', source: 'thanks_llm', target: 'thanks_out' },
      ],
    });

    const executors: NodeExecutorMap = {
      llm_generate: ({ resolvedData }) => ({
        output: (resolvedData as LlmGenerateNodeData).promptTemplate,
      }),
    };

    // True branch test
    const trueEvents: WsExecutionEvent[] = [];
    const trueRun = await executeWorkflowGraph({
      runId: 'run-cond-true',
      graph: makeFeedbackGraph('Found a bug on checkout'),
      executors,
      onEvent: (e) => trueEvents.push(e),
    });

    expect(trueRun.status).toBe('completed');
    expect(trueRun.outputs['triage_out']).toBe('Triage: Found a bug on checkout');
    expect(trueRun.outputs['thanks_out']).toBeUndefined();

    const trueSkippedIds = trueEvents
      .filter((e) => e.type === 'node:skipped')
      .map((e) => e.nodeId);
    expect(trueSkippedIds).toEqual(['thanks_llm', 'thanks_out']);

    // False branch test
    const falseEvents: WsExecutionEvent[] = [];
    const falseRun = await executeWorkflowGraph({
      runId: 'run-cond-false',
      graph: makeFeedbackGraph('Love the new dark UI!'),
      executors,
      onEvent: (e) => falseEvents.push(e),
    });

    expect(falseRun.status).toBe('completed');
    expect(falseRun.outputs['thanks_out']).toBe('Reply: Love the new dark UI!');
    expect(falseRun.outputs['triage_out']).toBeUndefined();

    const falseSkippedIds = falseEvents
      .filter((e) => e.type === 'node:skipped')
      .map((e) => e.nodeId);
    expect(falseSkippedIds).toEqual(['triage_llm', 'triage_out']);
  });

  it('emits node:error and fails run cleanly when an executor throws', async () => {
    const graph: WorkflowGraph = {
      nodes: [
        { id: 'in', type: 'input', position: { x: 0, y: 0 }, data: { label: 'In', value: 'https://example.com' } },
        { id: 'fetch', type: 'http_fetch', position: { x: 200, y: 0 }, data: { label: 'Fetch', url: '{{input}}', method: 'GET' } },
        { id: 'out', type: 'output', position: { x: 400, y: 0 }, data: { label: 'Out' } },
      ],
      edges: [
        { id: 'e1', source: 'in', target: 'fetch' },
        { id: 'e2', source: 'fetch', target: 'out' },
      ],
    };

    const events: WsExecutionEvent[] = [];
    const result = await executeWorkflowGraph({
      runId: 'run-err',
      graph,
      executors: {
        http_fetch: async () => {
          throw new Error('HTTP 500 Upstream Error');
        },
      },
      onEvent: (e) => events.push(e),
    });

    expect(result.status).toBe('failed');
    expect(events.some((e) => e.type === 'node:error' && e.nodeId === 'fetch')).toBe(
      true
    );
    const completeEvent = events.find((e) => e.type === 'run:complete');
    expect(completeEvent).toMatchObject({
      type: 'run:complete',
      runId: 'run-err',
      status: 'failed',
    });
    expect(result.outputs['out']).toBeUndefined();
  });

  it('executes independent parallel branches concurrently in the same wave and merges outputs', async () => {
    const graph: WorkflowGraph = {
      nodes: [
        { id: 'in', type: 'input', position: { x: 0, y: 0 }, data: { label: 'Input', value: 'FlowForge' } },
        { id: 'branch_a', type: 'llm_generate', position: { x: 200, y: -80 }, data: { label: 'Branch A', promptTemplate: 'A:{{input}}' } },
        { id: 'branch_b', type: 'llm_generate', position: { x: 200, y: 80 }, data: { label: 'Branch B', promptTemplate: 'B:{{input}}' } },
        { id: 'out', type: 'output', position: { x: 400, y: 0 }, data: { label: 'Merge Output' } },
      ],
      edges: [
        { id: 'e1', source: 'in', target: 'branch_a' },
        { id: 'e2', source: 'in', target: 'branch_b' },
        { id: 'e3', source: 'branch_a', target: 'out' },
        { id: 'e4', source: 'branch_b', target: 'out' },
      ],
    };

    const startTimes: Record<string, number> = {};
    const result = await executeWorkflowGraph({
      runId: 'run-parallel-1',
      graph,
      executors: {
        llm_generate: async ({ node, resolvedData }) => {
          startTimes[node.id] = Date.now();
          await new Promise((r) => setTimeout(r, 45));
          return { output: (resolvedData as LlmGenerateNodeData).promptTemplate };
        },
      },
    });

    expect(result.status).toBe('completed');
    expect(result.outputs['out']).toBe('A:FlowForge\n\nB:FlowForge');
    // Both branches must start within a few ms of each other (concurrent wave)
    expect(Math.abs(startTimes['branch_a'] - startTimes['branch_b'])).toBeLessThan(25);
  });

  it('retries transient node failures up to retryCount and tracks token usage', async () => {
    const graph: WorkflowGraph = {
      nodes: [
        { id: 'in', type: 'input', position: { x: 0, y: 0 }, data: { label: 'In', value: 'hello' } },
        {
          id: 'llm',
          type: 'llm_generate',
          position: { x: 200, y: 0 },
          data: {
            label: 'LLM',
            promptTemplate: '{{input}}',
            retryCount: 2,
            retryDelayMs: 50,
          },
        },
      ],
      edges: [{ id: 'e1', source: 'in', target: 'llm' }],
    };

    let calls = 0;
    const events: WsExecutionEvent[] = [];
    const result = await executeWorkflowGraph({
      runId: 'run-retry-1',
      graph,
      onEvent: (e) => events.push(e),
      executors: {
        llm_generate: async () => {
          calls += 1;
          if (calls < 3) {
            throw new Error('HTTP 503 Temporary Upstream Unavailable');
          }
          return {
            output: 'Recovered!',
            tokenUsage: {
              promptTokens: 12,
              completionTokens: 8,
              totalTokens: 20,
              model: 'gemini-3.5-flash-lite',
            },
          };
        },
      },
    });

    expect(result.status).toBe('completed');
    expect(result.outputs['llm']).toBe('Recovered!');
    expect(result.totalTokens).toBe(20);
    const retryEvents = events.filter((e) => e.type === 'node:retry');
    expect(retryEvents).toHaveLength(2);
    const llmLog = result.nodeLogs.find((l) => l.nodeId === 'llm');
    expect(llmLog?.attempts).toBe(3);
    expect(llmLog?.tokenUsage?.totalTokens).toBe(20);
  });

  it('does not retry non-retryable SsrfBlockedError', async () => {
    const graph: WorkflowGraph = {
      nodes: [
        {
          id: 'fetch',
          type: 'http_fetch',
          position: { x: 0, y: 0 },
          data: {
            label: 'Fetch',
            url: 'http://127.0.0.1:3001',
            method: 'GET',
            retryCount: 3,
            retryDelayMs: 50,
          },
        },
      ],
      edges: [],
    };

    let calls = 0;
    const result = await executeWorkflowGraph({
      runId: 'run-ssrf-no-retry',
      graph,
      executors: {
        http_fetch: async () => {
          calls += 1;
          throw new SsrfBlockedError('Blocked');
        },
      },
    });

    expect(result.status).toBe('failed');
    expect(calls).toBe(1);
    expect(result.nodeLogs[0]?.attempts).toBe(1);
  });

  it('caches repeated llm_generate executions and skips underlying provider on hit', async () => {
    const cache = new NodeOutputCache(600_000, 200);
    const llmMock = async ({ resolvedData }: { resolvedData: unknown }) => ({
      output: `Answer: ${(resolvedData as LlmGenerateNodeData).promptTemplate}`,
    });

    const graph: WorkflowGraph = {
      nodes: [
        { id: 'in', type: 'input', position: { x: 0, y: 0 }, data: { label: 'In', value: 'FlowForge' } },
        { id: 'llm', type: 'llm_generate', position: { x: 200, y: 0 }, data: { label: 'LLM', promptTemplate: 'Summarize {{input}}' } },
      ],
      edges: [{ id: 'e1', source: 'in', target: 'llm' }],
    };

    let invocations = 0;
    const executors: NodeExecutorMap = {
      llm_generate: async (ctx) => {
        invocations += 1;
        return llmMock(ctx);
      },
    };

    const first = await executeWorkflowGraph({
      runId: 'run-cache-1',
      graph,
      executors,
      nodeCache: cache,
    });
    expect(first.status).toBe('completed');
    expect(first.nodeLogs.find((l) => l.nodeId === 'llm')?.cached).toBeUndefined();
    expect(invocations).toBe(1);

    const secondEvents: WsExecutionEvent[] = [];
    const second = await executeWorkflowGraph({
      runId: 'run-cache-2',
      graph,
      executors,
      nodeCache: cache,
      onEvent: (e) => secondEvents.push(e),
    });
    expect(second.status).toBe('completed');
    expect(second.outputs['llm']).toBe('Answer: Summarize FlowForge');
    expect(invocations).toBe(1);
    expect(second.nodeLogs.find((l) => l.nodeId === 'llm')?.cached).toBe(true);
    expect(
      secondEvents.find((e) => e.type === 'node:success' && e.nodeId === 'llm')
    ).toMatchObject({ cached: true });

    // skipCache: true bypasses cache
    const bypassGraph: WorkflowGraph = {
      ...graph,
      nodes: [
        graph.nodes[0],
        {
          ...graph.nodes[1],
          data: { ...graph.nodes[1].data, skipCache: true },
        },
      ],
    };
    await executeWorkflowGraph({
      runId: 'run-cache-3',
      graph: bypassGraph,
      executors,
      nodeCache: cache,
    });
    expect(invocations).toBe(2);
  });

  it('includes resolved model ID in cache key and switches model mid-run between waves', async () => {
    const cache = new NodeOutputCache(600_000, 200);
    let currentWaveModel = 'gemini-3.5-flash-lite';
    const seenModels: string[] = [];

    const graph: WorkflowGraph = {
      nodes: [
        { id: 'in', type: 'input', position: { x: 0, y: 0 }, data: { label: 'In', value: 'FlowForge' } },
        { id: 'llm_1', type: 'llm_generate', position: { x: 200, y: 0 }, data: { label: 'Wave 1', promptTemplate: '{{input}}' } },
        { id: 'ext_1', type: 'extractor', position: { x: 400, y: 0 }, data: { label: 'Wave 2', mode: 'bullets', fields: 'summary' } },
      ],
      edges: [
        { id: 'e1', source: 'in', target: 'llm_1' },
        { id: 'e2', source: 'llm_1', target: 'ext_1' },
      ],
    };

    const executors: NodeExecutorMap = {
      llm_generate: async ({ resolvedData }) => {
        const model = (resolvedData as LlmGenerateNodeData).model ?? 'default';
        seenModels.push(model);
        // Simulate mid-run switch before wave 2 starts
        currentWaveModel = 'gemini-4-hydrogen';
        return { output: `llm:${model}` };
      },
      extractor: async ({ resolvedData }) => {
        const model = (resolvedData as { model?: string }).model ?? 'default';
        seenModels.push(model);
        return { output: `ext:${model}` };
      },
    };

    const res1 = await executeWorkflowGraph({
      runId: 'run-mid-1',
      graph,
      executors,
      nodeCache: cache,
      getModelOverride: () => currentWaveModel,
    });
    expect(res1.status).toBe('completed');
    expect(seenModels).toEqual(['gemini-3.5-flash-lite', 'gemini-4-hydrogen']);

    // Re-running with a different model on llm_1 must bypass stale cache for llm_1
    currentWaveModel = 'gemini-4-carbon';
    const res2 = await executeWorkflowGraph({
      runId: 'run-mid-2',
      graph,
      executors,
      nodeCache: cache,
      getModelOverride: () => currentWaveModel,
    });
    expect(res2.outputs['llm_1']).toBe('llm:gemini-4-carbon');
    expect(res2.nodeLogs.find((l) => l.nodeId === 'llm_1')?.cached).toBeUndefined();
  });
});
