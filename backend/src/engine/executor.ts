import type {
  ConditionNodeData,
  InputNodeData,
  NodeRunLog,
  NodeType,
  OutputNodeData,
  TokenUsage,
  WorkflowEdge,
  WorkflowGraph,
  WorkflowNode,
  WorkflowNodeData,
  WsExecutionEvent,
} from '@flowforge/shared';
import { env } from '../config/env.js';
import { SsrfBlockedError } from '../security/ssrf.js';
import { metrics } from '../services/metrics.js';
import { evaluateCondition } from './condition.js';
import { validateAndSortGraph } from './dag.js';
import { interpolateConfig } from './interpolation.js';
import {
  CACHEABLE_NODE_TYPES,
  defaultNodeOutputCache,
  type NodeOutputCache,
} from './nodeCache.js';

export interface NodeExecutionContext {
  runId: string;
  node: WorkflowNode;
  resolvedData: WorkflowNodeData;
  directInput: string;
  outputs: Record<string, string>;
  signal?: AbortSignal;
}

export interface NodeExecutionResult {
  output: string;
  branch?: 'true' | 'false';
  tokenUsage?: TokenUsage;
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
  signal?: AbortSignal;
  nodeCache?: NodeOutputCache | null;
  defaultModel?: string;
  getModelOverride?: () => string | undefined;
}

export interface ExecuteWorkflowResult {
  status: 'completed' | 'failed';
  totalDurationMs: number;
  totalTokens: number;
  outputs: Record<string, string>;
  nodeLogs: NodeRunLog[];
}

function defaultRetryCountFor(type: NodeType): number {
  return type === 'http_fetch' || type === 'llm_generate' ? 2 : 0;
}

function isNonRetryableError(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  if (err instanceof SsrfBlockedError) return true;
  if (err instanceof Error) {
    if (err.name === 'AbortError') return true;
    if ((err as { retryable?: boolean }).retryable === false) return true;
    if (
      /GEMINI_API_KEY|OPENAI_API_KEY|Invalid URL|Unsupported protocol|Invalid regular expression|NOT_FOUND|PERMISSION_DENIED|UNAUTHENTICATED|INVALID_ARGUMENT/i.test(
        err.message
      )
    ) {
      return true;
    }
  }
  return false;
}

async function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return;
  if (signal?.aborted) {
    throw new Error('Run cancelled by user.');
  }
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Run cancelled by user.'));
    };

    signal?.addEventListener('abort', onAbort, { once: true });
  });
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
 * Executes a validated workflow DAG in parallel topological waves using Kahn's
 * dependency tracking, with variable interpolation, per-node retries,
 * cooperative cancellation, token tracking, and real-time event streaming.
 */
export async function executeWorkflowGraph(
  options: ExecuteWorkflowOptions
): Promise<ExecuteWorkflowResult> {
  const {
    runId,
    graph,
    executors = {},
    onEvent,
    signal,
    nodeCache = defaultNodeOutputCache,
    defaultModel = env.geminiModel,
    getModelOverride,
  } = options;
  const { orderedNodeIds, nodeMap, incomingEdges, outgoingEdges } =
    validateAndSortGraph(graph);

  const mergedExecutors: NodeExecutorMap = {
    ...DEFAULT_CORE_EXECUTORS,
    ...executors,
  };

  const outputs: Record<string, string> = {};
  const nodeLogs: NodeRunLog[] = [];
  const nodeStates = new Map<string, 'success' | 'error' | 'skipped'>();
  const conditionBranches = new Map<string, 'true' | 'false'>();
  const remainingInDegree = new Map<string, number>();

  const readyQueue: string[] = [];
  for (const nodeId of orderedNodeIds) {
    const deg = (incomingEdges.get(nodeId) ?? []).length;
    remainingInDegree.set(nodeId, deg);
    if (deg === 0) {
      readyQueue.push(nodeId);
    }
  }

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

  const enqueueReadyChildren = (completedNodeIds: string[]) => {
    for (const parentId of completedNodeIds) {
      for (const edge of outgoingEdges.get(parentId) ?? []) {
        const nextDeg = (remainingInDegree.get(edge.target) ?? 0) - 1;
        remainingInDegree.set(edge.target, nextDeg);
        if (nextDeg === 0) {
          readyQueue.push(edge.target);
        }
      }
    }
  };

  metrics.recordRunStart();
  const runStartedAt = Date.now();
  let hasError = false;
  let totalTokens = 0;

  while (readyQueue.length > 0 && !hasError) {
    if (signal?.aborted) {
      hasError = true;
      nodeLogs.push({
        nodeId: 'workflow',
        status: 'error',
        error: 'Run cancelled by user.',
        timestamp: new Date().toISOString(),
      });
      onEvent?.({
        type: 'node:error',
        runId,
        nodeId: 'workflow',
        error: 'Run cancelled by user.',
        durationMs: Date.now() - runStartedAt,
      });
      break;
    }

    const wave = readyQueue.splice(0, readyQueue.length);
    const toSkip: string[] = [];
    const toRun: string[] = [];

    for (const nodeId of wave) {
      const incoming = incomingEdges.get(nodeId) ?? [];
      if (incoming.length > 0 && !incoming.some(isEdgeActive)) {
        toSkip.push(nodeId);
      } else {
        toRun.push(nodeId);
      }
    }

    for (const nodeId of toSkip) {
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
    }
    enqueueReadyChildren(toSkip);

    if (toRun.length === 0) {
      continue;
    }

    const outputsSnapshot = { ...outputs };
    // Read latest run-level model override at the start of each topological wave
    const activeWaveModelOverride = getModelOverride?.()?.trim() || undefined;

    await Promise.all(
      toRun.map(async (nodeId) => {
        const node = nodeMap.get(nodeId)!;
        const incoming = incomingEdges.get(nodeId) ?? [];

        const activeParentOutputs = incoming
          .filter(isEdgeActive)
          .map((edge) => outputsSnapshot[edge.source] ?? '');

        const directInput =
          activeParentOutputs.length === 0
            ? ''
            : activeParentOutputs.length === 1
              ? activeParentOutputs[0]
              : activeParentOutputs.join('\n\n');

        const resolvedData = interpolateConfig(
          node.data,
          outputsSnapshot,
          directInput
        );

        let resolvedModel: string | undefined;
        if (node.type === 'llm_generate' || node.type === 'extractor') {
          const explicitNodeModel = (
            resolvedData as { model?: string }
          ).model?.trim();
          resolvedModel = explicitNodeModel || activeWaveModelOverride || defaultModel;
          if (!explicitNodeModel && activeWaveModelOverride) {
            (resolvedData as { model?: string }).model = activeWaveModelOverride;
          }
        }

        const executor = mergedExecutors[node.type];

        const maxRetries = Math.min(
          5,
          Math.max(0, Math.floor(resolvedData.retryCount ?? defaultRetryCountFor(node.type)))
        );
        const baseDelayMs = Math.min(
          10_000,
          Math.max(50, Math.floor(resolvedData.retryDelayMs ?? 500))
        );

        onEvent?.({
          type: 'node:start',
          runId,
          nodeId: node.id,
          timestamp: new Date().toISOString(),
        });

        const nodeStartMs = Date.now();
        let attempts = 0;

        try {
          if (!executor) {
            throw new Error(
              `No executor registered for node type "${node.type}".`
            );
          }

          const shouldUseCache =
            nodeCache !== null &&
            CACHEABLE_NODE_TYPES.has(node.type) &&
            !resolvedData.skipCache;
          const cacheKey = shouldUseCache
            ? nodeCache.computeKey(
                node.type,
                resolvedData,
                directInput,
                resolvedModel
              )
            : null;

          let result: NodeExecutionResult | null = null;
          let cacheHit = false;

          if (cacheKey) {
            const cachedPayload = await nodeCache!.get(cacheKey);
            if (cachedPayload) {
              result = {
                output: cachedPayload.output,
                tokenUsage: cachedPayload.tokenUsage,
              };
              cacheHit = true;
              attempts = 0;
            }
          }

          if (!result) {
            let lastError: unknown = null;

            for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
              attempts = attempt;
              if (signal?.aborted) {
                throw new Error('Run cancelled by user.');
              }

              try {
                result = await executor({
                  runId,
                  node,
                  resolvedData,
                  directInput,
                  outputs: outputsSnapshot,
                  signal,
                });
                break;
              } catch (err) {
                lastError = err;
                if (attempt > maxRetries || isNonRetryableError(err, signal)) {
                  throw err;
                }
                const backoffMs = baseDelayMs * Math.pow(2, attempt - 1);
                onEvent?.({
                  type: 'node:retry',
                  runId,
                  nodeId: node.id,
                  attempt: attempt + 1,
                  maxAttempts: maxRetries + 1,
                  delayMs: backoffMs,
                  error: err instanceof Error ? err.message : String(err),
                });
                await abortableSleep(backoffMs, signal);
              }
            }

            if (!result) {
              throw lastError instanceof Error
                ? lastError
                : new Error('Node execution failed.');
            }

            if (cacheKey) {
              await nodeCache!.set(cacheKey, {
                output: result.output,
                tokenUsage: result.tokenUsage,
              });
            }
          }

          const durationMs = Date.now() - nodeStartMs;
          outputs[nodeId] = result.output;
          nodeStates.set(nodeId, 'success');
          metrics.recordNodeExecution(cacheHit ? 0 : attempts);

          if (!cacheHit && result.tokenUsage) {
            totalTokens += result.tokenUsage.totalTokens;
            metrics.recordTokens(result.tokenUsage);
          }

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
            attempts,
            cached: cacheHit || undefined,
            tokenUsage: result.tokenUsage,
            timestamp: new Date().toISOString(),
          });

          onEvent?.({
            type: 'node:success',
            runId,
            nodeId,
            output: result.output,
            durationMs,
            attempts,
            cached: cacheHit || undefined,
            tokenUsage: result.tokenUsage,
          });
        } catch (err) {
          const durationMs = Date.now() - nodeStartMs;
          const errorMessage = signal?.aborted
            ? 'Run cancelled by user.'
            : err instanceof Error
              ? err.message
              : String(err);

          nodeStates.set(nodeId, 'error');
          hasError = true;
          metrics.recordNodeExecution(Math.max(1, attempts));

          nodeLogs.push({
            nodeId,
            status: 'error',
            error: errorMessage,
            durationMs,
            attempts: Math.max(1, attempts),
            timestamp: new Date().toISOString(),
          });

          onEvent?.({
            type: 'node:error',
            runId,
            nodeId,
            error: errorMessage,
            durationMs,
            attempts: Math.max(1, attempts),
          });
        }
      })
    );

    if (!hasError) {
      enqueueReadyChildren(toRun);
    }
  }

  const status: 'completed' | 'failed' = hasError ? 'failed' : 'completed';
  const totalDurationMs = Date.now() - runStartedAt;
  metrics.recordRunComplete(status, totalDurationMs, Boolean(signal?.aborted));

  onEvent?.({
    type: 'run:complete',
    runId,
    status,
    totalDurationMs,
    totalTokens,
    outputs,
  });

  return {
    status,
    totalDurationMs,
    totalTokens,
    outputs,
    nodeLogs,
  };
}
