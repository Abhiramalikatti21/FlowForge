import Fastify from 'fastify';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkflowGraph, WorkflowRecord } from '@flowforge/shared';
import * as workflowsRepo from '../../db/workflowsRepo.js';
import { RunManager, type WebSocketClient } from '../../services/runManager.js';
import { registerWorkflowRoutes } from '../workflows.js';

vi.mock('../../db/workflowsRepo.js', () => ({
  listWorkflows: vi.fn(),
  getWorkflowById: vi.fn(),
  createWorkflow: vi.fn(),
  updateWorkflow: vi.fn(),
  deleteWorkflow: vi.fn(),
  createWorkflowRun: vi.fn(),
  completeWorkflowRun: vi.fn().mockResolvedValue(undefined),
  listWorkflowRuns: vi.fn(),
  getWorkflowRunById: vi.fn(),
}));

const VALID_UUID = '11111111-1111-4111-8111-111111111111';
const RUN_UUID = '22222222-2222-4222-8222-222222222222';

function makeWorkflow(graph: WorkflowGraph): WorkflowRecord {
  return {
    id: VALID_UUID,
    name: 'Test Workflow',
    description: '',
    graph_json: graph,
    created_at: '2026-12-09T00:00:00.000Z',
    updated_at: '2026-12-09T00:00:00.000Z',
  };
}

describe('Workflow REST Routes & RunManager Replay', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 400 with cycleNodeIds when running a cyclic graph', async () => {
    const app = Fastify();
    const runManager = new RunManager({});
    registerWorkflowRoutes(app, runManager);

    const cyclicGraph: WorkflowGraph = {
      nodes: [
        { id: 'a', type: 'input', position: { x: 0, y: 0 }, data: { label: 'A', value: 'x' } },
        { id: 'b', type: 'output', position: { x: 100, y: 0 }, data: { label: 'B' } },
      ],
      edges: [
        { id: 'e1', source: 'a', target: 'b' },
        { id: 'e2', source: 'b', target: 'a' },
      ],
    };

    vi.mocked(workflowsRepo.getWorkflowById).mockResolvedValue(
      makeWorkflow(cyclicGraph)
    );

    const res = await app.inject({
      method: 'POST',
      url: `/api/workflows/${VALID_UUID}/run`,
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.error).toMatch(/cycle/i);
    expect(body.cycleNodeIds).toEqual(expect.arrayContaining(['a', 'b']));
    expect(workflowsRepo.createWorkflowRun).not.toHaveBeenCalled();

    await app.close();
  });

  it('starts async execution on valid DAG and replays WebSocket events to late subscribers', async () => {
    const app = Fastify();
    const runManager = new RunManager({});
    registerWorkflowRoutes(app, runManager);

    const linearGraph: WorkflowGraph = {
      nodes: [
        { id: 'in_1', type: 'input', position: { x: 0, y: 0 }, data: { label: 'In', value: 'hello' } },
        { id: 'out_1', type: 'output', position: { x: 200, y: 0 }, data: { label: 'Out' } },
      ],
      edges: [{ id: 'e1', source: 'in_1', target: 'out_1' }],
    };

    vi.mocked(workflowsRepo.getWorkflowById).mockResolvedValue(
      makeWorkflow(linearGraph)
    );
    vi.mocked(workflowsRepo.createWorkflowRun).mockResolvedValue({
      id: RUN_UUID,
      workflow_id: VALID_UUID,
      status: 'running',
      node_logs: [],
      started_at: '2026-12-09T00:00:00.000Z',
      completed_at: null,
    });

    const res = await app.inject({
      method: 'POST',
      url: `/api/workflows/${VALID_UUID}/run`,
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ runId: RUN_UUID });

    // Wait briefly for setImmediate execution to finish
    await new Promise((r) => setTimeout(r, 30));

    const received: string[] = [];
    const mockSocket: WebSocketClient = {
      readyState: 1,
      send: (data: string) => received.push(data),
      on: () => mockSocket,
    };

    await runManager.attachClient(RUN_UUID, mockSocket);
    const parsedTypes = received.map((msg) => JSON.parse(msg).type);
    expect(parsedTypes).toEqual([
      'node:start',
      'node:success',
      'node:start',
      'node:success',
      'run:complete',
    ]);

    await app.close();
  });

  it('triggers workflow via POST /api/hooks/:workflowId with 202 Accepted and injects payload into input node', async () => {
    const app = Fastify();
    const runManager = new RunManager({});
    const startSpy = vi.spyOn(runManager, 'startRun');
    registerWorkflowRoutes(app, runManager);

    const graph: WorkflowGraph = {
      nodes: [
        { id: 'in_1', type: 'input', position: { x: 0, y: 0 }, data: { label: 'In', value: 'default' } },
        { id: 'out_1', type: 'output', position: { x: 200, y: 0 }, data: { label: 'Out' } },
      ],
      edges: [{ id: 'e1', source: 'in_1', target: 'out_1' }],
    };

    vi.mocked(workflowsRepo.getWorkflowById).mockResolvedValue(
      makeWorkflow(graph)
    );
    vi.mocked(workflowsRepo.createWorkflowRun).mockResolvedValue({
      id: RUN_UUID,
      workflow_id: VALID_UUID,
      status: 'running',
      node_logs: [],
      started_at: '2026-12-09T00:00:00.000Z',
      completed_at: null,
    });

    const res = await app.inject({
      method: 'POST',
      url: `/api/hooks/${VALID_UUID}`,
      payload: { event: 'deploy', repo: 'flowforge' },
    });

    expect(res.statusCode).toBe(202);
    expect(res.json()).toEqual({
      runId: RUN_UUID,
      workflowId: VALID_UUID,
      status: 'running',
    });

    expect(startSpy).toHaveBeenCalledTimes(1);
    const passedGraph = startSpy.mock.calls[0][1];
    expect((passedGraph.nodes[0].data as { value: string }).value).toBe(
      JSON.stringify({ event: 'deploy', repo: 'flowforge' })
    );

    await app.close();
  });

  it('accepts modelOverride on /run and live model updates on PATCH /api/runs/:runId/model', async () => {
    const app = Fastify();
    const runManager = new RunManager({});
    const startSpy = vi.spyOn(runManager, 'startRun');
    const modelSpy = vi.spyOn(runManager, 'setRunModelOverride');
    registerWorkflowRoutes(app, runManager);

    const graph: WorkflowGraph = {
      nodes: [
        { id: 'in_1', type: 'input', position: { x: 0, y: 0 }, data: { label: 'In', value: 'hi' } },
      ],
      edges: [],
    };
    vi.mocked(workflowsRepo.getWorkflowById).mockResolvedValue(
      makeWorkflow(graph)
    );
    vi.mocked(workflowsRepo.createWorkflowRun).mockResolvedValue({
      id: RUN_UUID,
      workflow_id: VALID_UUID,
      status: 'running',
      node_logs: [],
      started_at: '2026-12-09T00:00:00.000Z',
      completed_at: null,
    });

    const runRes = await app.inject({
      method: 'POST',
      url: `/api/workflows/${VALID_UUID}/run`,
      payload: { modelOverride: 'gemini-4-hydrogen' },
    });
    expect(runRes.statusCode).toBe(200);
    expect(startSpy).toHaveBeenCalledWith(
      RUN_UUID,
      graph,
      'gemini-4-hydrogen'
    );

    const patchRes = await app.inject({
      method: 'PATCH',
      url: `/api/runs/${RUN_UUID}/model`,
      payload: { model: 'gemini-4-carbon' },
    });
    expect(patchRes.statusCode).toBe(200);
    expect(patchRes.json()).toEqual({
      runId: RUN_UUID,
      model: 'gemini-4-carbon',
    });
    expect(modelSpy).toHaveBeenCalledWith(RUN_UUID, 'gemini-4-carbon');

    await app.close();
  });
});
