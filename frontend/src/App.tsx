import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addEdge,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
} from '@xyflow/react';
import type {
  NodeType,
  WorkflowEdge,
  WorkflowGraph,
  WorkflowNode,
  WorkflowNodeData,
  WorkflowRecord,
  WorkflowRunRecord,
  WsExecutionEvent,
} from '@flowforge/shared';
import { ApiError, WS_URL, api, type StarterTemplateDto } from './api/client';
import type { FlowNode } from './components/CustomNode';
import { KnowledgeMetricsModal } from './components/KnowledgeMetricsModal';
import { LeftSidebar } from './components/LeftSidebar';
import type { UpstreamNodeRef } from './components/NodeConfigForm';
import { ResizeHandle } from './components/ResizeHandle';
import { RightSidebar } from './components/RightSidebar';
import type { LiveLogEntry } from './components/RunHistoryPanel';
import {
  ToastContainer,
  type ToastItem,
  type ToastVariant,
} from './components/ToastContainer';
import { TopBar } from './components/TopBar';
import { WebhookModal } from './components/WebhookModal';
import { WorkflowCanvas } from './components/WorkflowCanvas';
import {
  buildUniqueNodeId,
  createDefaultNodeData,
} from './constants/nodes';
import { computeTidyLayout } from './utils/layout';
import {
  ExecutionContext,
  type NodeRuntimeState,
} from './context/ExecutionContext';

function toFlowNodes(nodes: WorkflowNode[]): FlowNode[] {
  return nodes.map((n) => ({
    id: n.id,
    type: n.type,
    position: n.position,
    data: n.data,
  }));
}

function toFlowEdges(edges: WorkflowEdge[]): Edge[] {
  return edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle ?? undefined,
    targetHandle: e.targetHandle ?? undefined,
  }));
}

function toSharedGraph(nodes: FlowNode[], edges: Edge[]): WorkflowGraph {
  return {
    nodes: nodes.map((n) => ({
      id: n.id,
      type: n.type as NodeType,
      position: n.position,
      data: n.data,
    })),
    edges: edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle ?? null,
      targetHandle: e.targetHandle ?? null,
    })),
  };
}

const LEFT_WIDTH_KEY = 'flowforge.leftSidebarWidth';
const RIGHT_WIDTH_KEY = 'flowforge.rightSidebarWidth';
const DEFAULT_LEFT_WIDTH = 264;
const DEFAULT_RIGHT_WIDTH = 380;

function loadSavedWidth(key: string, fallback: number, min: number, max: number): number {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
      return parsed;
    }
  } catch {
    // Ignore storage access errors
  }
  return fallback;
}

function mapRunLogsToNodeStates(
  run: WorkflowRunRecord
): Record<string, NodeRuntimeState> {
  const mapped: Record<string, NodeRuntimeState> = {};
  for (const log of run.node_logs) {
    mapped[log.nodeId] = {
      status: log.status,
      output: log.output,
      error: log.error,
      durationMs: log.durationMs,
      attempts: log.attempts,
      cached: log.cached,
      tokenUsage: log.tokenUsage,
    };
  }
  return mapped;
}

function FlowForgeWorkspace() {
  const [healthStatus, setHealthStatus] = useState<'checking' | 'ok' | 'error'>(
    'checking'
  );
  const [workflows, setWorkflows] = useState<WorkflowRecord[]>([]);
  const [templates, setTemplates] = useState<StarterTemplateDto[]>([]);
  const [activeWorkflowId, setActiveWorkflowId] = useState<string | null>(null);
  const [workflowName, setWorkflowName] = useState('Untitled Workflow');
  const [workflowDesc, setWorkflowDesc] = useState('');

  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isRunning, setIsRunning] = useState(false);

  const [nodeStates, setNodeStates] = useState<Record<string, NodeRuntimeState>>(
    {}
  );
  const [liveLogs, setLiveLogs] = useState<LiveLogEntry[]>([]);
  const [runs, setRuns] = useState<WorkflowRunRecord[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [selectedModel, setSelectedModel] = useState<string>('');
  const [showKnowledgeModal, setShowKnowledgeModal] = useState(false);
  const [showWebhookModal, setShowWebhookModal] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [leftWidth, setLeftWidth] = useState<number>(() =>
    loadSavedWidth(LEFT_WIDTH_KEY, DEFAULT_LEFT_WIDTH, 200, 440)
  );
  const [rightWidth, setRightWidth] = useState<number>(() =>
    loadSavedWidth(RIGHT_WIDTH_KEY, DEFAULT_RIGHT_WIDTH, 280, 680)
  );

  useEffect(() => {
    try {
      localStorage.setItem(LEFT_WIDTH_KEY, String(leftWidth));
    } catch {
      // Ignore storage access errors
    }
  }, [leftWidth]);

  useEffect(() => {
    try {
      localStorage.setItem(RIGHT_WIDTH_KEY, String(rightWidth));
    } catch {
      // Ignore storage access errors
    }
  }, [rightWidth]);

  const wsRef = useRef<WebSocket | null>(null);

  const dismissToast = useCallback((id: string) => {
    setToasts((curr) => curr.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (variant: ToastVariant, title: string, message?: string) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((curr) => [...curr, { id, variant, title, message }]);
      const durationMs = variant === 'error' ? 8000 : 4500;
      setTimeout(() => {
        setToasts((curr) => curr.filter((t) => t.id !== id));
      }, durationMs);
    },
    []
  );

  const closeActiveSocket = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.onopen = null;
      wsRef.current.onmessage = null;
      wsRef.current.onerror = null;
      wsRef.current.onclose = null;
      if (
        wsRef.current.readyState === WebSocket.OPEN ||
        wsRef.current.readyState === WebSocket.CONNECTING
      ) {
        wsRef.current.close();
      }
      wsRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      closeActiveSocket();
    };
  }, [closeActiveSocket]);

  const refreshRunHistory = useCallback(async (workflowId: string) => {
    try {
      const history = await api.listWorkflowRuns(workflowId);
      setRuns(history);
    } catch {
      // Non-blocking history fetch
    }
  }, []);

  const loadWorkflowIntoCanvas = useCallback(
    (wf: WorkflowRecord) => {
      closeActiveSocket();
      setIsRunning(false);
      setActiveWorkflowId(wf.id);
      setWorkflowName(wf.name);
      setWorkflowDesc(wf.description ?? '');
      setNodes(toFlowNodes(wf.graph_json.nodes ?? []));
      setEdges(toFlowEdges(wf.graph_json.edges ?? []));
      setSelectedNodeId(null);
      setNodeStates({});
      setLiveLogs([]);
      setSelectedRunId(null);
      setIsDirty(false);
      void refreshRunHistory(wf.id);
    },
    [closeActiveSocket, refreshRunHistory, setEdges, setNodes]
  );

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      try {
        const health = await api.checkHealth();
        if (!cancelled) {
          setHealthStatus(health.status === 'ok' ? 'ok' : 'error');
        }
      } catch {
        if (!cancelled) {
          setHealthStatus('error');
        }
      }

      try {
        const [tmplList, wfList] = await Promise.all([
          api.listTemplates(),
          api.listWorkflows(),
        ]);
        if (cancelled) return;
        setTemplates(tmplList);
        setWorkflows(wfList);
        if (wfList.length > 0) {
          loadWorkflowIntoCanvas(wfList[0]);
        }
      } catch (err) {
        if (!cancelled) {
          addToast(
            'error',
            'Failed to load workflows',
            err instanceof Error
              ? err.message
              : 'Could not reach the FlowForge backend.'
          );
        }
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [addToast, loadWorkflowIntoCanvas]);

  const handleNodesChange: typeof onNodesChange = useCallback(
    (changes) => {
      onNodesChange(changes);
      if (changes.some((c) => c.type !== 'select')) {
        setIsDirty(true);
      }
    },
    [onNodesChange]
  );

  const handleEdgesChange: typeof onEdgesChange = useCallback(
    (changes) => {
      onEdgesChange(changes);
      if (changes.some((c) => c.type !== 'select')) {
        setIsDirty(true);
      }
    },
    [onEdgesChange]
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      setEdges((eds) =>
        addEdge(
          {
            ...connection,
            id: `e-${connection.source}-${connection.sourceHandle ?? 'out'}-${connection.target}-${Date.now()}`,
          },
          eds
        )
      );
      setIsDirty(true);
    },
    [setEdges]
  );

  const addNodeAtPosition = useCallback(
    (type: NodeType, position: { x: number; y: number }) => {
      setNodes((current) => {
        const id = buildUniqueNodeId(
          type,
          current.map((n) => n.id)
        );
        const newNode: FlowNode = {
          id,
          type,
          position,
          data: createDefaultNodeData(type),
        };
        setSelectedNodeId(id);
        return [...current, newNode];
      });
      setShowHistory(false);
      setIsDirty(true);
    },
    [setNodes]
  );

  const handleQuickAddNode = useCallback(
    (type: NodeType) => {
      const offset = (nodes.length % 5) * 40;
      addNodeAtPosition(type, { x: 180 + offset, y: 140 + offset });
    },
    [addNodeAtPosition, nodes.length]
  );

  const handleUpdateNodeData = useCallback(
    (nodeId: string, nextData: WorkflowNodeData) => {
      setNodes((curr) =>
        curr.map((node) =>
          node.id === nodeId ? { ...node, data: nextData } : node
        )
      );
      setIsDirty(true);
    },
    [setNodes]
  );

  const handleDeleteNode = useCallback(
    (nodeId: string) => {
      setNodes((curr) => curr.filter((n) => n.id !== nodeId));
      setEdges((curr) =>
        curr.filter((e) => e.source !== nodeId && e.target !== nodeId)
      );
      if (selectedNodeId === nodeId) {
        setSelectedNodeId(null);
      }
      setIsDirty(true);
    },
    [selectedNodeId, setEdges, setNodes]
  );

  const saveWorkflow = useCallback(
    async (silent = false): Promise<WorkflowRecord | null> => {
      setIsSaving(true);
      try {
        const graph_json = toSharedGraph(nodes, edges);
        if (activeWorkflowId) {
          const updated = await api.updateWorkflow(activeWorkflowId, {
            name: workflowName,
            description: workflowDesc,
            graph_json,
          });
          setWorkflows((curr) =>
            curr.map((w) => (w.id === updated.id ? updated : w))
          );
          setIsDirty(false);
          if (!silent) {
            addToast('success', 'Workflow saved', `"${updated.name}" updated.`);
          }
          return updated;
        }

        const created = await api.createWorkflow({
          name: workflowName,
          description: workflowDesc,
          graph_json,
        });
        setWorkflows((curr) => [created, ...curr]);
        setActiveWorkflowId(created.id);
        setIsDirty(false);
        if (!silent) {
          addToast('success', 'Workflow created', `"${created.name}" saved.`);
        }
        return created;
      } catch (err) {
        addToast(
          'error',
          'Save failed',
          err instanceof Error ? err.message : 'Unable to save workflow.'
        );
        return null;
      } finally {
        setIsSaving(false);
      }
    },
    [activeWorkflowId, addToast, edges, nodes, workflowDesc, workflowName]
  );

  const handleDeleteWorkflow = useCallback(
    async (id: string) => {
      try {
        await api.deleteWorkflow(id);
        setWorkflows((curr) => curr.filter((w) => w.id !== id));
        if (activeWorkflowId === id) {
          closeActiveSocket();
          setIsRunning(false);
          setActiveWorkflowId(null);
          setWorkflowName('Untitled Workflow');
          setWorkflowDesc('');
          setNodes([]);
          setEdges([]);
          setSelectedNodeId(null);
          setNodeStates({});
          setLiveLogs([]);
          setRuns([]);
          setSelectedRunId(null);
          setIsDirty(false);
        }
        addToast('info', 'Workflow deleted');
      } catch (err) {
        addToast(
          'error',
          'Delete failed',
          err instanceof Error ? err.message : 'Could not delete workflow.'
        );
      }
    },
    [activeWorkflowId, addToast, closeActiveSocket, setEdges, setNodes]
  );

  const handleLoadTemplate = useCallback(
    async (template: StarterTemplateDto) => {
      try {
        const created = await api.createWorkflow({
          name: template.name,
          description: template.description,
          graph_json: template.graph_json,
        });
        setWorkflows((curr) => [created, ...curr]);
        loadWorkflowIntoCanvas(created);
        addToast('info', 'Template loaded', `Created "${created.name}".`);
      } catch (err) {
        addToast(
          'error',
          'Failed to load template',
          err instanceof Error ? err.message : 'Network error.'
        );
      }
    },
    [addToast, loadWorkflowIntoCanvas]
  );

  const handleNewWorkflow = useCallback(() => {
    closeActiveSocket();
    setIsRunning(false);
    setActiveWorkflowId(null);
    setWorkflowName('Untitled Workflow');
    setWorkflowDesc('');
    setNodes([]);
    setEdges([]);
    setSelectedNodeId(null);
    setNodeStates({});
    setLiveLogs([]);
    setRuns([]);
    setSelectedRunId(null);
    setIsDirty(false);
  }, [closeActiveSocket, setEdges, setNodes]);

  const subscribeToRunStream = useCallback(
    (runId: string, targetId: string) => {
      closeActiveSocket();
      setSelectedRunId(null);
      setActiveRunId(runId);
      setIsRunning(true);

      const initialStates: Record<string, NodeRuntimeState> = {};
      for (const node of nodes) {
        initialStates[node.id] = { status: 'idle' };
      }
      setNodeStates(initialStates);
      setLiveLogs([]);

      let completed = false;
      let sawNodeError = false;
      const ws = new WebSocket(`${WS_URL}/ws/runs/${runId}`);
      wsRef.current = ws;

      ws.onmessage = (messageEvent) => {
        let event: WsExecutionEvent;
        try {
          event = JSON.parse(String(messageEvent.data)) as WsExecutionEvent;
        } catch {
          return;
        }

        const nowIso = new Date().toISOString();

        switch (event.type) {
          case 'node:start': {
            setNodeStates((curr) => ({
              ...curr,
              [event.nodeId]: { status: 'running' },
            }));
            setLiveLogs((curr) => [
              ...curr,
              {
                id: `${event.nodeId}-start-${Date.now()}`,
                nodeId: event.nodeId,
                type: 'start',
                message: 'Executing node...',
                timestamp: event.timestamp || nowIso,
              },
            ]);
            break;
          }

          case 'node:retry': {
            setNodeStates((curr) => ({
              ...curr,
              [event.nodeId]: {
                ...curr[event.nodeId],
                status: 'running',
                attempts: event.attempt,
              },
            }));
            setLiveLogs((curr) => [
              ...curr,
              {
                id: `${event.nodeId}-retry-${event.attempt}-${Date.now()}`,
                nodeId: event.nodeId,
                type: 'retry',
                message: `Retry ${event.attempt}/${event.maxAttempts} in ${event.delayMs}ms (${event.error})`,
                timestamp: nowIso,
              },
            ]);
            break;
          }

          case 'node:success': {
            setNodeStates((curr) => ({
              ...curr,
              [event.nodeId]: {
                status: 'success',
                output: event.output,
                durationMs: event.durationMs,
                attempts: event.attempts,
                cached: event.cached,
                tokenUsage: event.tokenUsage,
              },
            }));
            setLiveLogs((curr) => [
              ...curr,
              {
                id: `${event.nodeId}-success-${Date.now()}`,
                nodeId: event.nodeId,
                type: 'success',
                message: `${event.cached ? '[Cached] ' : ''}${
                  event.output
                    ? event.output.slice(0, 120)
                    : 'Completed with empty output.'
                }`,
                durationMs: event.durationMs,
                timestamp: nowIso,
              },
            ]);
            break;
          }

          case 'node:skipped': {
            setNodeStates((curr) => ({
              ...curr,
              [event.nodeId]: { status: 'skipped' },
            }));
            setLiveLogs((curr) => [
              ...curr,
              {
                id: `${event.nodeId}-skipped-${Date.now()}`,
                nodeId: event.nodeId,
                type: 'skipped',
                message: 'Skipped on inactive condition branch.',
                timestamp: nowIso,
              },
            ]);
            break;
          }

          case 'node:error': {
            sawNodeError = true;
            setNodeStates((curr) => ({
              ...curr,
              [event.nodeId]: {
                status: 'error',
                error: event.error,
                durationMs: event.durationMs,
                attempts: event.attempts,
              },
            }));
            setLiveLogs((curr) => [
              ...curr,
              {
                id: `${event.nodeId}-error-${Date.now()}`,
                nodeId: event.nodeId,
                type: 'error',
                message: event.error,
                durationMs: event.durationMs,
                timestamp: nowIso,
              },
            ]);

            const isApiKeyMissing = /GEMINI_API_KEY/i.test(event.error);
            addToast(
              'error',
              isApiKeyMissing
                ? 'Missing GEMINI_API_KEY'
                : `Node "${event.nodeId}" failed`,
              event.error
            );
            break;
          }

          case 'run:model_changed': {
            setLiveLogs((curr) => [
              ...curr,
              {
                id: `model-changed-${Date.now()}`,
                nodeId: 'model',
                type: 'model',
                message: `Switched active run model to "${event.model}" for upcoming waves.`,
                timestamp: event.timestamp || nowIso,
              },
            ]);
            break;
          }

          case 'run:complete': {
            completed = true;
            setIsRunning(false);
            setActiveRunId(null);
            const tokenSuffix =
              event.totalTokens && event.totalTokens > 0
                ? ` (${event.totalTokens} tokens)`
                : '';
            setLiveLogs((curr) => [
              ...curr,
              {
                id: `run-complete-${Date.now()}`,
                nodeId: 'workflow',
                type: 'complete',
                message: `Run ${event.status} in ${event.totalDurationMs}ms${tokenSuffix}.`,
                durationMs: event.totalDurationMs,
                timestamp: nowIso,
              },
            ]);

            if (event.status === 'completed') {
              addToast(
                'success',
                'Workflow completed',
                `Finished in ${event.totalDurationMs}ms${tokenSuffix}.`
              );
            } else if (!sawNodeError) {
              addToast('error', 'Workflow run failed', 'Check execution logs.');
            }

            void refreshRunHistory(targetId);
            closeActiveSocket();
            break;
          }
        }
      };

      ws.onerror = () => {
        if (!completed) {
          setIsRunning(false);
          addToast(
            'error',
            'WebSocket connection error',
            'Lost real-time stream to backend.'
          );
        }
      };

      ws.onclose = () => {
        if (!completed) {
          setIsRunning(false);
          void refreshRunHistory(targetId);
        }
      };
    },
    [addToast, closeActiveSocket, nodes, refreshRunHistory]
  );

  const handleRun = useCallback(async () => {
    if (nodes.length === 0) {
      addToast(
        'warning',
        'Empty canvas',
        'Add at least one node before running the workflow.'
      );
      return;
    }

    closeActiveSocket();
    setSelectedRunId(null);
    setIsRunning(true);

    let targetId = activeWorkflowId;
    if (isDirty || !targetId) {
      const saved = await saveWorkflow(true);
      if (!saved) {
        setIsRunning(false);
        return;
      }
      targetId = saved.id;
    }

    try {
      const res = await api.runWorkflow(targetId, {
        modelOverride: selectedModel || undefined,
      });
      subscribeToRunStream(res.runId, targetId);
    } catch (err) {
      setIsRunning(false);
      if (err instanceof ApiError && err.status === 400) {
        const isCycle =
          (err.cycleNodeIds && err.cycleNodeIds.length > 0) ||
          /cycle/i.test(err.message);
        if (isCycle && err.cycleNodeIds && err.cycleNodeIds.length > 0) {
          const cycleStates: Record<string, NodeRuntimeState> = {};
          for (const cycleId of err.cycleNodeIds) {
            cycleStates[cycleId] = {
              status: 'error',
              error: 'Cycle detected: break loop to run DAG.',
            };
          }
          setNodeStates(cycleStates);
        }
        addToast(
          'error',
          isCycle ? 'Cycle Detected (400)' : 'Invalid Workflow Graph (400)',
          err.message
        );
      } else {
        addToast(
          'error',
          'Failed to start run',
          err instanceof Error ? err.message : 'Network error.'
        );
      }
    }
  }, [
    activeWorkflowId,
    addToast,
    closeActiveSocket,
    isDirty,
    nodes.length,
    saveWorkflow,
    selectedModel,
    subscribeToRunStream,
  ]);

  const handleChangeModel = useCallback(
    async (nextModel: string) => {
      setSelectedModel(nextModel);
      if (isRunning && activeRunId) {
        try {
          await api.updateRunModel(activeRunId, nextModel);
          addToast(
            'info',
            'Mid-run model switched',
            `Next wave will use "${nextModel || 'Default (Env)'}".`
          );
        } catch (err) {
          addToast(
            'error',
            'Model switch failed',
            err instanceof Error ? err.message : 'Could not update run model.'
          );
        }
      }
    },
    [activeRunId, addToast, isRunning]
  );

  const handleCancelRun = useCallback(async () => {
    if (!activeRunId) return;
    try {
      await api.cancelRun(activeRunId);
      addToast('warning', 'Cancelling run...', 'Stopping active execution.');
    } catch (err) {
      addToast(
        'error',
        'Cancel failed',
        err instanceof Error ? err.message : 'Unable to cancel run.'
      );
    }
  }, [activeRunId, addToast]);

  const handleOpenWebhookModal = useCallback(async () => {
    if (nodes.length === 0) {
      addToast(
        'warning',
        'Empty canvas',
        'Add nodes to the workflow before setting up a webhook trigger.'
      );
      return;
    }
    if (!activeWorkflowId || isDirty) {
      const saved = await saveWorkflow(true);
      if (!saved) return;
    }
    setShowWebhookModal(true);
  }, [activeWorkflowId, addToast, isDirty, nodes.length, saveWorkflow]);

  const handleSelectHistoricalRun = useCallback((run: WorkflowRunRecord) => {
    setSelectedRunId(run.id);
    setNodeStates(mapRunLogsToNodeStates(run));
  }, []);

  const handleClearSelectedRun = useCallback(() => {
    setSelectedRunId(null);
    setNodeStates({});
  }, []);

  const handleTidyLayout = useCallback(() => {
    setNodes((current) => computeTidyLayout(current, edges));
    setIsDirty(true);
  }, [edges, setNodes]);

  const handleExportJson = useCallback(() => {
    const payload = {
      name: workflowName,
      description: workflowDesc,
      graph_json: toSharedGraph(nodes, edges),
    };
    const slug = (workflowName || 'workflow')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${slug || 'workflow'}.flowforge.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    addToast('success', 'Workflow exported', 'Downloaded .flowforge.json');
  }, [addToast, edges, nodes, workflowDesc, workflowName]);

  const handleImportJsonFile = useCallback(
    async (file: File) => {
      try {
        const raw = await file.text();
        const parsed = JSON.parse(raw) as {
          name?: string;
          description?: string;
          graph_json?: WorkflowGraph;
          nodes?: WorkflowNode[];
          edges?: WorkflowEdge[];
        };

        const graph: WorkflowGraph | undefined = parsed.graph_json
          ? parsed.graph_json
          : parsed.nodes && parsed.edges
            ? { nodes: parsed.nodes, edges: parsed.edges }
            : undefined;

        if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) {
          throw new Error('JSON must contain graph_json with nodes and edges.');
        }

        const importedName =
          parsed.name?.trim() || file.name.replace(/\.json$/i, '');
        const created = await api.createWorkflow({
          name: importedName,
          description: parsed.description ?? '',
          graph_json: graph,
        });
        setWorkflows((curr) => [created, ...curr]);
        loadWorkflowIntoCanvas(created);
        addToast('success', 'Workflow imported', `Loaded "${created.name}".`);
      } catch (err) {
        addToast(
          'error',
          'Import failed',
          err instanceof Error ? err.message : 'Invalid workflow JSON file.'
        );
      }
    },
    [addToast, loadWorkflowIntoCanvas]
  );

  // Keyboard shortcuts: Ctrl/Cmd+S to save, Ctrl/Cmd+Enter to run
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() === 's') {
        event.preventDefault();
        void saveWorkflow(false);
      } else if (event.key === 'Enter' && !isRunning) {
        event.preventDefault();
        void handleRun();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRun, isRunning, saveWorkflow]);

  const styledEdges = useMemo<Edge[]>(() => {
    return edges.map((edge) => {
      const sourceState = nodeStates[edge.source]?.status ?? 'idle';
      const targetState = nodeStates[edge.target]?.status ?? 'idle';

      const baseLabel =
        edge.sourceHandle === 'true'
          ? 'true'
          : edge.sourceHandle === 'false'
            ? 'false'
            : undefined;

      if (targetState === 'running') {
        return {
          ...edge,
          animated: true,
          label: baseLabel,
          labelStyle: { fill: '#93c5fd', fontSize: 10, fontWeight: 600 },
          labelBgStyle: { fill: '#0b0f17', fillOpacity: 0.85 },
          style: { stroke: '#3b82f6', strokeWidth: 2.5 },
        };
      }

      if (targetState === 'skipped' || sourceState === 'skipped') {
        return {
          ...edge,
          animated: false,
          label: baseLabel,
          labelStyle: { fill: '#64748b', fontSize: 10 },
          labelBgStyle: { fill: '#0b0f17', fillOpacity: 0.75 },
          style: {
            stroke: '#334155',
            strokeWidth: 1.5,
            strokeDasharray: '5 5',
            opacity: 0.5,
          },
        };
      }

      if (targetState === 'error' || sourceState === 'error') {
        return {
          ...edge,
          animated: false,
          label: baseLabel,
          labelStyle: { fill: '#fda4af', fontSize: 10, fontWeight: 600 },
          labelBgStyle: { fill: '#0b0f17', fillOpacity: 0.85 },
          style: { stroke: '#f43f5e', strokeWidth: 2 },
        };
      }

      if (sourceState === 'success' && targetState === 'success') {
        return {
          ...edge,
          animated: false,
          label: baseLabel,
          labelStyle: { fill: '#6ee7b7', fontSize: 10, fontWeight: 600 },
          labelBgStyle: { fill: '#0b0f17', fillOpacity: 0.85 },
          style: { stroke: '#10b981', strokeWidth: 2.5 },
        };
      }

      return {
        ...edge,
        animated: false,
        label: baseLabel,
        labelStyle: {
          fill:
            edge.sourceHandle === 'true'
              ? '#6ee7b7'
              : edge.sourceHandle === 'false'
                ? '#fda4af'
                : '#94a3b8',
          fontSize: 10,
          fontWeight: 600,
        },
        labelBgStyle: { fill: '#0b0f17', fillOpacity: 0.85 },
        style: { stroke: '#6366f1', strokeWidth: 2 },
      };
    });
  }, [edges, nodeStates]);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId]
  );

  const upstreamNodes = useMemo<UpstreamNodeRef[]>(() => {
    if (!selectedNodeId) return [];
    const nodeById = new Map(nodes.map((n) => [n.id, n]));
    const directParents = new Set(
      edges.filter((e) => e.target === selectedNodeId).map((e) => e.source)
    );
    const visited = new Set<string>([selectedNodeId]);
    const queue = Array.from(directParents);
    const ordered: UpstreamNodeRef[] = [];

    while (queue.length > 0) {
      const currentId = queue.shift()!;
      if (visited.has(currentId)) continue;
      visited.add(currentId);

      const node = nodeById.get(currentId);
      if (node) {
        ordered.push({
          id: node.id,
          label: node.data.label || node.id,
          isDirectParent: directParents.has(node.id),
        });
      }

      for (const edge of edges) {
        if (edge.target === currentId && !visited.has(edge.source)) {
          queue.push(edge.source);
        }
      }
    }

    return ordered;
  }, [edges, nodes, selectedNodeId]);

  const executionContextValue = useMemo(() => ({ nodeStates }), [nodeStates]);

  return (
    <ExecutionContext.Provider value={executionContextValue}>
      <div className="flex h-screen flex-col overflow-hidden bg-canvas text-slate-100">
        <TopBar
          workflowName={workflowName}
          activeWorkflowId={activeWorkflowId}
          onChangeName={(name) => {
            setWorkflowName(name);
            setIsDirty(true);
          }}
          selectedModel={selectedModel}
          onChangeModel={(model) => void handleChangeModel(model)}
          isDirty={isDirty}
          isSaving={isSaving}
          isRunning={isRunning}
          showHistory={showHistory}
          onToggleHistory={() => setShowHistory((prev) => !prev)}
          onSave={() => void saveWorkflow(false)}
          onRun={() => void handleRun()}
          onCancelRun={() => void handleCancelRun()}
          onNewWorkflow={handleNewWorkflow}
          onOpenWebhookModal={() => void handleOpenWebhookModal()}
          onOpenKnowledgeModal={() => setShowKnowledgeModal(true)}
          onExportJson={handleExportJson}
          onImportJsonFile={(file) => void handleImportJsonFile(file)}
          healthStatus={healthStatus}
        />

        <div className="flex min-h-0 flex-1">
          <LeftSidebar
            width={leftWidth}
            workflows={workflows}
            templates={templates}
            activeWorkflowId={activeWorkflowId}
            onSelectWorkflow={loadWorkflowIntoCanvas}
            onDeleteWorkflow={(id) => void handleDeleteWorkflow(id)}
            onLoadTemplate={(tmpl) => void handleLoadTemplate(tmpl)}
            onQuickAddNode={handleQuickAddNode}
          />

          <ResizeHandle
            direction="vertical"
            onResizeDelta={(delta) =>
              setLeftWidth((w) => Math.min(440, Math.max(200, w + delta)))
            }
            onReset={() => setLeftWidth(DEFAULT_LEFT_WIDTH)}
            title="Drag to resize left sidebar (double-click to reset)"
          />

          <WorkflowCanvas
            nodes={nodes}
            edges={styledEdges}
            onNodesChange={handleNodesChange}
            onEdgesChange={handleEdgesChange}
            onConnect={handleConnect}
            onSelectNode={(id) => {
              setSelectedNodeId(id);
              if (id) setShowHistory(false);
            }}
            onDropNewNode={addNodeAtPosition}
            onTidyLayout={handleTidyLayout}
          />

          <ResizeHandle
            direction="vertical"
            onResizeDelta={(delta) =>
              setRightWidth((w) => Math.min(680, Math.max(280, w - delta)))
            }
            onReset={() => setRightWidth(DEFAULT_RIGHT_WIDTH)}
            title="Drag to resize right inspector panel (double-click to reset)"
          />

          <RightSidebar
            width={rightWidth}
            selectedNode={selectedNode}
            upstreamNodes={upstreamNodes}
            showHistory={showHistory}
            onUpdateNodeData={handleUpdateNodeData}
            onDeleteNode={handleDeleteNode}
            liveLogs={liveLogs}
            isRunning={isRunning}
            runs={runs}
            selectedRunId={selectedRunId}
            onSelectRun={handleSelectHistoricalRun}
            onClearSelectedRun={handleClearSelectedRun}
          />
        </div>

        <KnowledgeMetricsModal
          isOpen={showKnowledgeModal}
          onClose={() => setShowKnowledgeModal(false)}
          onNotify={addToast}
        />

        <WebhookModal
          isOpen={showWebhookModal}
          workflowId={activeWorkflowId}
          workflowName={workflowName}
          onClose={() => setShowWebhookModal(false)}
          onTriggered={(runId, wfId) => subscribeToRunStream(runId, wfId)}
          onNotify={addToast}
        />

        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </div>
    </ExecutionContext.Provider>
  );
}

export default function App() {
  return (
    <ReactFlowProvider>
      <FlowForgeWorkspace />
    </ReactFlowProvider>
  );
}
