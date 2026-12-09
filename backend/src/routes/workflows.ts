import type { FastifyInstance } from 'fastify';
import type { InputNodeData, WorkflowGraph } from '@flowforge/shared';
import { knowledgeRepo } from '../db/knowledgeRepo.js';
import { STARTER_TEMPLATES } from '../db/seed.js';
import {
  createWorkflow,
  createWorkflowRun,
  deleteWorkflow,
  getWorkflowById,
  listWorkflowRuns,
  listWorkflows,
  updateWorkflow,
} from '../db/workflowsRepo.js';
import { validateAndSortGraph } from '../engine/dag.js';
import { CycleDetectedError, GraphValidationError } from '../engine/errors.js';
import { checkRateLimit } from '../redis/rateLimiter.js';
import type { RunManager } from '../services/runManager.js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(id: string): boolean {
  return UUID_REGEX.test(id);
}

export function registerWorkflowRoutes(
  app: FastifyInstance,
  runManager: RunManager
): void {
  app.get('/api/templates', async () => {
    return STARTER_TEMPLATES;
  });

  app.get('/api/knowledge', async () => {
    return knowledgeRepo.listCollections();
  });

  app.delete<{ Params: { collection: string } }>(
    '/api/knowledge/:collection',
    async (request) => {
      const deleted = await knowledgeRepo.deleteCollection(
        request.params.collection
      );
      return { collection: request.params.collection, deleted };
    }
  );

  app.get('/api/workflows', async () => {
    return listWorkflows();
  });

  app.post<{
    Body: {
      name?: string;
      description?: string;
      graph_json?: WorkflowGraph;
    };
  }>('/api/workflows', async (request, reply) => {
    const { name, description, graph_json } = request.body ?? {};
    const graph: WorkflowGraph = graph_json ?? { nodes: [], edges: [] };

    const created = await createWorkflow({
      name: name ?? 'Untitled Workflow',
      description: description ?? '',
      graph_json: graph,
    });

    reply.code(201);
    return created;
  });

  app.get<{ Params: { id: string } }>(
    '/api/workflows/:id',
    async (request, reply) => {
      const { id } = request.params;
      if (!isValidUuid(id)) {
        reply.code(400);
        return { error: 'Invalid workflow ID format.' };
      }

      const workflow = await getWorkflowById(id);
      if (!workflow) {
        reply.code(404);
        return { error: 'Workflow not found.' };
      }

      return workflow;
    }
  );

  app.put<{
    Params: { id: string };
    Body: {
      name?: string;
      description?: string;
      graph_json?: WorkflowGraph;
    };
  }>('/api/workflows/:id', async (request, reply) => {
    const { id } = request.params;
    if (!isValidUuid(id)) {
      reply.code(400);
      return { error: 'Invalid workflow ID format.' };
    }

    const updated = await updateWorkflow(id, request.body ?? {});
    if (!updated) {
      reply.code(404);
      return { error: 'Workflow not found.' };
    }

    return updated;
  });

  app.delete<{ Params: { id: string } }>(
    '/api/workflows/:id',
    async (request, reply) => {
      const { id } = request.params;
      if (!isValidUuid(id)) {
        reply.code(400);
        return { error: 'Invalid workflow ID format.' };
      }

      const deleted = await deleteWorkflow(id);
      if (!deleted) {
        reply.code(404);
        return { error: 'Workflow not found.' };
      }

      reply.code(204);
      return null;
    }
  );

  app.post<{
    Params: { id: string };
    Body: { graph_json?: WorkflowGraph; modelOverride?: string } | undefined;
  }>('/api/workflows/:id/run', async (request, reply) => {
    const rate = await checkRateLimit(request.ip || 'anonymous');
    if (!rate.allowed) {
      reply.code(429);
      return {
        error: `Rate limit exceeded. Try again in ${rate.retryAfterSeconds}s.`,
      };
    }

    const { id } = request.params;
    if (!isValidUuid(id)) {
      reply.code(400);
      return { error: 'Invalid workflow ID format.' };
    }

    const workflow = await getWorkflowById(id);
    if (!workflow) {
      reply.code(404);
      return { error: 'Workflow not found.' };
    }

    const graph = request.body?.graph_json ?? workflow.graph_json;
    if (!graph.nodes || graph.nodes.length === 0) {
      reply.code(400);
      return { error: 'Cannot run an empty workflow graph.' };
    }

    try {
      validateAndSortGraph(graph);
    } catch (err) {
      if (err instanceof CycleDetectedError) {
        reply.code(400);
        return {
          error: err.message,
          cycleNodeIds: err.cycleNodeIds,
        };
      }
      if (err instanceof GraphValidationError) {
        reply.code(400);
        return { error: err.message };
      }
      throw err;
    }

    const run = await createWorkflowRun(workflow.id);
    runManager.startRun(run.id, graph, request.body?.modelOverride);

    return { runId: run.id };
  });

  app.get<{ Params: { id: string } }>(
    '/api/workflows/:id/runs',
    async (request, reply) => {
      const { id } = request.params;
      if (!isValidUuid(id)) {
        reply.code(400);
        return { error: 'Invalid workflow ID format.' };
      }

      const workflow = await getWorkflowById(id);
      if (!workflow) {
        reply.code(404);
        return { error: 'Workflow not found.' };
      }

      return listWorkflowRuns(id);
    }
  );

  app.post<{ Params: { runId: string } }>(
    '/api/runs/:runId/cancel',
    async (request, reply) => {
      const { runId } = request.params;
      if (!isValidUuid(runId)) {
        reply.code(400);
        return { error: 'Invalid run ID format.' };
      }

      const cancelled = await runManager.cancelRun(runId);
      return { runId, cancelled };
    }
  );

  app.patch<{
    Params: { runId: string };
    Body: { model?: string } | undefined;
  }>('/api/runs/:runId/model', async (request, reply) => {
    const { runId } = request.params;
    if (!isValidUuid(runId)) {
      reply.code(400);
      return { error: 'Invalid run ID format.' };
    }

    const model = (request.body?.model ?? '').trim();
    await runManager.setRunModelOverride(runId, model);
    return { runId, model: model || 'default' };
  });

  app.post<{
    Params: { workflowId: string };
    Body: unknown;
  }>('/api/hooks/:workflowId', async (request, reply) => {
    const rate = await checkRateLimit(request.ip || 'anonymous');
    if (!rate.allowed) {
      reply.code(429);
      return {
        error: `Rate limit exceeded. Try again in ${rate.retryAfterSeconds}s.`,
      };
    }

    const { workflowId } = request.params;
    if (!isValidUuid(workflowId)) {
      reply.code(400);
      return { error: 'Invalid workflow ID format.' };
    }

    const workflow = await getWorkflowById(workflowId);
    if (!workflow) {
      reply.code(404);
      return { error: 'Workflow not found.' };
    }

    const graph = structuredClone(workflow.graph_json);
    if (!graph.nodes || graph.nodes.length === 0) {
      reply.code(400);
      return { error: 'Cannot run an empty workflow graph.' };
    }

    if (request.body !== undefined && request.body !== null) {
      const payloadString =
        typeof request.body === 'string'
          ? request.body
          : JSON.stringify(request.body);
      for (const node of graph.nodes) {
        if (node.type === 'input') {
          (node.data as InputNodeData).value = payloadString;
          break;
        }
      }
    }

    try {
      validateAndSortGraph(graph);
    } catch (err) {
      if (err instanceof CycleDetectedError) {
        reply.code(400);
        return {
          error: err.message,
          cycleNodeIds: err.cycleNodeIds,
        };
      }
      if (err instanceof GraphValidationError) {
        reply.code(400);
        return { error: err.message };
      }
      throw err;
    }

    const run = await createWorkflowRun(workflow.id);
    runManager.startRun(run.id, graph);

    reply.code(202);
    return {
      runId: run.id,
      workflowId: workflow.id,
      status: 'running',
    };
  });
}
