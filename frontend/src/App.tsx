import { useCallback, useEffect, useMemo, useState } from 'react';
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
  WorkflowRecord,
} from '@flowforge/shared';
import { api, type StarterTemplateDto } from './api/client';
import type { FlowNode } from './components/CustomNode';
import { LeftSidebar } from './components/LeftSidebar';
import { RightSidebar } from './components/RightSidebar';
import { TopBar } from './components/TopBar';
import { WorkflowCanvas } from './components/WorkflowCanvas';
import {
  buildUniqueNodeId,
  createDefaultNodeData,
} from './constants/nodes';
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

  const loadWorkflowIntoCanvas = useCallback(
    (wf: WorkflowRecord) => {
      setActiveWorkflowId(wf.id);
      setWorkflowName(wf.name);
      setWorkflowDesc(wf.description ?? '');
      setNodes(toFlowNodes(wf.graph_json.nodes ?? []));
      setEdges(toFlowEdges(wf.graph_json.edges ?? []));
      setSelectedNodeId(null);
      setNodeStates({});
      setIsDirty(false);
    },
    [setEdges, setNodes]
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
        console.error('Failed to load initial workflows:', err);
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [loadWorkflowIntoCanvas]);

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

  const handleSave = useCallback(async () => {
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
      return created;
    } finally {
      setIsSaving(false);
    }
  }, [activeWorkflowId, edges, nodes, workflowDesc, workflowName]);

  const handleDeleteWorkflow = useCallback(
    async (id: string) => {
      await api.deleteWorkflow(id);
      setWorkflows((curr) => curr.filter((w) => w.id !== id));
      if (activeWorkflowId === id) {
        setActiveWorkflowId(null);
        setWorkflowName('Untitled Workflow');
        setWorkflowDesc('');
        setNodes([]);
        setEdges([]);
        setSelectedNodeId(null);
        setNodeStates({});
        setIsDirty(false);
      }
    },
    [activeWorkflowId, setEdges, setNodes]
  );

  const handleLoadTemplate = useCallback(
    async (template: StarterTemplateDto) => {
      const created = await api.createWorkflow({
        name: template.name,
        description: template.description,
        graph_json: template.graph_json,
      });
      setWorkflows((curr) => [created, ...curr]);
      loadWorkflowIntoCanvas(created);
    },
    [loadWorkflowIntoCanvas]
  );

  const handleNewWorkflow = useCallback(() => {
    setActiveWorkflowId(null);
    setWorkflowName('Untitled Workflow');
    setWorkflowDesc('');
    setNodes([]);
    setEdges([]);
    setSelectedNodeId(null);
    setNodeStates({});
    setIsDirty(false);
  }, [setEdges, setNodes]);

  const handleRun = useCallback(async () => {
    setIsRunning(true);
    try {
      const saved = isDirty || !activeWorkflowId ? await handleSave() : null;
      const targetId = saved?.id ?? activeWorkflowId;
      if (!targetId) return;
      await api.runWorkflow(targetId, toSharedGraph(nodes, edges));
    } finally {
      setIsRunning(false);
    }
  }, [activeWorkflowId, edges, handleSave, isDirty, nodes]);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId]
  );

  const executionContextValue = useMemo(() => ({ nodeStates }), [nodeStates]);

  return (
    <ExecutionContext.Provider value={executionContextValue}>
      <div className="flex h-screen flex-col overflow-hidden bg-canvas text-slate-100">
        <TopBar
          workflowName={workflowName}
          onChangeName={(name) => {
            setWorkflowName(name);
            setIsDirty(true);
          }}
          isDirty={isDirty}
          isSaving={isSaving}
          isRunning={isRunning}
          showHistory={showHistory}
          onToggleHistory={() => setShowHistory((prev) => !prev)}
          onSave={() => void handleSave()}
          onRun={() => void handleRun()}
          onNewWorkflow={handleNewWorkflow}
          healthStatus={healthStatus}
        />

        <div className="flex min-h-0 flex-1">
          <LeftSidebar
            workflows={workflows}
            templates={templates}
            activeWorkflowId={activeWorkflowId}
            onSelectWorkflow={loadWorkflowIntoCanvas}
            onDeleteWorkflow={(id) => void handleDeleteWorkflow(id)}
            onLoadTemplate={(tmpl) => void handleLoadTemplate(tmpl)}
            onQuickAddNode={handleQuickAddNode}
          />

          <WorkflowCanvas
            nodes={nodes}
            edges={edges}
            onNodesChange={handleNodesChange}
            onEdgesChange={handleEdgesChange}
            onConnect={handleConnect}
            onSelectNode={(id) => {
              setSelectedNodeId(id);
              if (id) setShowHistory(false);
            }}
            onDropNewNode={addNodeAtPosition}
          />

          <RightSidebar
            selectedNode={selectedNode}
            showHistory={showHistory}
            onDeleteNode={handleDeleteNode}
          />
        </div>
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
