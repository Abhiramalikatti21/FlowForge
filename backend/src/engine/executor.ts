import type {
  ConditionNodeData,
  InputNodeData,
  NodeRunLog,
  NodeType,
  OutputNodeData,
  WorkflowEdge,
  WorkflowGraph,
  WorkflowNode,
  WorkflowNodeData,
  WsExecutionEvent,
} from '@flowforge/shared';
import { evaluateCondition } from './condition.js';
import { validateAndSortGraph } from './dag.js';
import { interpolateConfig } from './interpolation.js';

export interface NodeExecutionContext {
  runId: string;
  node: WorkflowNode;
  resolvedData: WorkflowNodeData;
  directInput: string;
  outputs: Record<string, string>;
}

export interface NodeExecutionResult {
  output: string;
  branch?: 'true' | 'false';
}

export type NodeExecutor = (
  ctx: NodeExecutionContext
) => Promise<NodeExecutionResult> | NodeExecutionResult;

export type NodeExecutorMap = Partial<Record<NodeType, NodeExecutor>>;

export interface ExecuteWorkflowOptions {
  runId: string;
  graph: WorkflowGraph;
  executors?: NodeExecutorMap;
  onEvent?: (event: WsExecutionEvent) => void;
}

export interface ExecuteWorkflowResult {
  status: 'completed' | 'failed';
  totalDurationMs: number;
  outputs: Record<string, string>;
  nodeLogs: NodeRunLog[];
}

const DEFAULT_CORE_EXECUTORS: Partial<Record<NodeType, NodeExecutor>> = {
  input: ({ resolvedData }) => {
    const data = resolvedData as InputNodeData;
    return { output: data.value ?? '' };
  },
  condition: ({ resolvedData, directInput }) => {
    const data = resolvedData as ConditionNodeData;
    const matched = evaluateCondition(directInput, data);
    return {
      output: directInput,
      branch: matched ? 'true' : 'false',
    };
  },
  output: ({ resolvedData, directInput }) => {
    const data = resolvedData as OutputNodeData;
    if (data.format === 'json' && directInput.trim().length > 0) {
      try {
        const parsed = JSON.parse(directInput);
        return { output: JSON.stringify(parsed, null, 2) };
      } catch {
        return { output: directInput };
      }
    }
    return { output: directInput };
  },
};

/**
 * Executes a validated workflow DAG in topological order with variable
 * interpolation, conditional branch skipping, and real-time event streaming.
 */
export async function executeWorkflowGraph(
  options: ExecuteWorkflowOptions
): Promise<ExecuteWorkflowResult> {
  const { runId, graph, executors = {}, onEvent } = options;
  const { orderedNodeIds, nodeMap, incomingEdges } = validateAndSortGraph(graph);

  const mergedExecutors: NodeExecutorMap = {
    ...DEFAULT_CORE_EXECUTORS,
    ...executors,
  };

  const outputs: Record<string, string> = {};
  const nodeLogs: NodeRunLog[] = [];
  const nodeStates = new Map<string, 'success' | 'error' | 'skipped'>();
  const conditionBranches = new Map<string, 'true' | 'false'>();

  const isEdgeActive = (edge: WorkflowEdge): boolean => {
    if (nodeStates.get(edge.source) !== 'success') {
      return false;
    }
    const sourceNode = nodeMap.get(edge.source);
    if (sourceNode?.type === 'condition') {
      const chosenBranch = conditionBranches.get(edge.source);
      return edge.sourceHandle === chosenBranch;
    }
    return true;
  };

  const runStartedAt = Date.now();
  let hasError = false;

  for (const nodeId of orderedNodeIds) {
    const node = nodeMap.get(nodeId)!;
    const incoming = incomingEdges.get(nodeId) ?? [];

    if (incoming.length > 0) {
      const activeIncoming = incoming.filter(isEdgeActive);
      if (activeIncoming.length === 0) {
        nodeStates.set(nodeId, 'skipped');
        nodeLogs.push({
          nodeId,
          status: 'skipped',
          timestamp: new Date().toISOString(),
        });
        onEvent?.({
          type: 'node:skipped',
          runId,
          nodeId,
        });
        continue;
      }
    }

    const activeParentOutputs = incoming
      .filter(isEdgeActive)
      .map((edge) => outputs[edge.source] ?? '');

    const directInput =
      activeParentOutputs.length === 0
        ? ''
        : activeParentOutputs.length === 1
          ? activeParentOutputs[0]
          : activeParentOutputs.join('\n\n');

    const resolvedData = interpolateConfig(node.data, outputs, directInput);
    const executor = mergedExecutors[node.type];

    const startedIso = new Date().toISOString();
    onEvent?.({
      type: 'node:start',
      runId,
      nodeId,
      timestamp: startedIso,
    });

    const nodeStartMs = Date.now();

    try {
      if (!executor) {
        throw new Error(`No executor registered for node type "${node.type}".`);
      }

      const result = await executor({
        runId,
        node,
        resolvedData,
        directInput,
        outputs,
      });

      const durationMs = Date.now() - nodeStartMs;
      outputs[nodeId] = result.output;
      nodeStates.set(nodeId, 'success');

      if (node.type === 'condition') {
        if (!result.branch) {
          throw new Error(
            `Condition node "${nodeId}" executor did not return a branch decision.`
          );
        }
        conditionBranches.set(nodeId, result.branch);
      }

      nodeLogs.push({
        nodeId,
        status: 'success',
        output: result.output,
        durationMs,
        timestamp: new Date().toISOString(),
      });

      onEvent?.({
        type: 'node:success',
        runId,
        nodeId,
        output: result.output,
        durationMs,
      });
    } catch (err) {
      const durationMs = Date.now() - nodeStartMs;
      const errorMessage = err instanceof Error ? err.message : String(err);

      nodeStates.set(nodeId, 'error');
      hasError = true;

      nodeLogs.push({
        nodeId,
        status: 'error',
        error: errorMessage,
        durationMs,
        timestamp: new Date().toISOString(),
      });

      onEvent?.({
        type: 'node:error',
        runId,
        nodeId,
        error: errorMessage,
        durationMs,
      });

      break;
    }
  }

  const status: 'completed' | 'failed' = hasError ? 'failed' : 'completed';
  const totalDurationMs = Date.now() - runStartedAt;

  onEvent?.({
    type: 'run:complete',
    runId,
    status,
    totalDurationMs,
    outputs,
  });

  return {
    status,
    totalDurationMs,
    outputs,
    nodeLogs,
  };
}
