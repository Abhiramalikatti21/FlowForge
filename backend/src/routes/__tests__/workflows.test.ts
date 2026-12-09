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
});
