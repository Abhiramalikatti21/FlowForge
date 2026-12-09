import { useCallback, type DragEvent } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  Panel,
  ReactFlow,
  useReactFlow,
  type Edge,
  type NodeTypes,
  type OnConnect,
  type OnEdgesChange,
  type OnNodesChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Wand2 } from 'lucide-react';
import type { NodeType } from '@flowforge/shared';
import { CustomNode, type FlowNode } from './CustomNode';

const nodeTypes: NodeTypes = {
  input: CustomNode,
  http_fetch: CustomNode,
  llm_generate: CustomNode,
  extractor: CustomNode,
  condition: CustomNode,
  output: CustomNode,
  ssl_check: CustomNode,
  security_headers: CustomNode,
  dns_lookup: CustomNode,
  secret_scan: CustomNode,
  webhook_notify: CustomNode,
  rag_ingest: CustomNode,
  rag_retrieve: CustomNode,
};

interface WorkflowCanvasProps {
  nodes: FlowNode[];
  edges: Edge[];
  onNodesChange: OnNodesChange<FlowNode>;
  onEdgesChange: OnEdgesChange<Edge>;
  onConnect: OnConnect;
  onSelectNode: (nodeId: string | null) => void;
  onDropNewNode: (type: NodeType, position: { x: number; y: number }) => void;
  onTidyLayout: () => void;
}

export function WorkflowCanvas({
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onSelectNode,
  onDropNewNode,
  onTidyLayout,
}: WorkflowCanvasProps) {
  const { screenToFlowPosition, fitView } = useReactFlow();

  const handleDragOver = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  const handleDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      const rawType = event.dataTransfer.getData('application/flowforge-node');
      if (!rawType) {
        return;
      }

      const position = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });
      onDropNewNode(rawType as NodeType, position);
    },
    [screenToFlowPosition, onDropNewNode]
  );

  const handleTidyClick = () => {
    onTidyLayout();
    requestAnimationFrame(() => {
      void fitView({ padding: 0.25, duration: 300 });
    });
  };

  return (
    <div
      className="relative flex-1 bg-canvas"
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeClick={(_event, node) => onSelectNode(node.id)}
        onPaneClick={() => onSelectNode(null)}
        fitView
        fitViewOptions={{ padding: 0.25 }}
        deleteKeyCode={['Backspace', 'Delete']}
        defaultEdgeOptions={{
          animated: false,
          style: { stroke: '#6366f1', strokeWidth: 2 },
        }}
        colorMode="dark"
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={20}
          size={1}
          color="#263147"
        />
        <Controls className="!border-border !bg-panel !text-slate-200" />
        <MiniMap
          nodeColor="#334155"
          maskColor="rgba(11, 15, 23, 0.75)"
          className="!border !border-border !bg-panel"
        />

        {nodes.length > 0 && (
          <Panel position="top-left">
            <button
              type="button"
              onClick={handleTidyClick}
              title="Arrange nodes into clean topological columns"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-panel/90 px-3 py-1.5 text-xs font-medium text-slate-200 shadow-lg backdrop-blur transition hover:border-indigo-500/60 hover:bg-surface hover:text-white"
            >
              <Wand2 className="h-3.5 w-3.5 text-indigo-400" />
              <span>Tidy Layout</span>
            </button>
          </Panel>
        )}
      </ReactFlow>

      {nodes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="rounded-xl border border-dashed border-border bg-panel/80 px-6 py-4 text-center backdrop-blur">
            <p className="text-sm font-medium text-slate-200">
              Canvas is empty
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Drag nodes from the palette or pick a Starter Template on the left.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
