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
});
