import { SlidersHorizontal, Trash2 } from 'lucide-react';
import type { NodeType } from '@flowforge/shared';
import { NODE_META_MAP } from '../constants/nodes';
import { useNodeRuntimeState } from '../context/ExecutionContext';
import type { FlowNode } from './CustomNode';
import { NodeIcon } from './NodeIcon';

interface RightSidebarProps {
  selectedNode: FlowNode | null;
  showHistory: boolean;
  onDeleteNode: (nodeId: string) => void;
}

export function RightSidebar({
  selectedNode,
  showHistory,
  onDeleteNode,
}: RightSidebarProps) {
  const runtime = useNodeRuntimeState(selectedNode?.id ?? '');

  if (showHistory || !selectedNode) {
    return (
      <aside className="flex w-80 shrink-0 flex-col border-l border-border bg-panel">
        <div className="flex h-11 items-center justify-between border-b border-border px-4">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            {showHistory ? 'Execution & Run History' : 'Inspector'}
          </span>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface text-slate-400">
            <SlidersHorizontal className="h-5 w-5" />
          </div>
          <p className="mt-3 text-xs font-medium text-slate-200">
            {showHistory
              ? 'Run History & Live Logs'
              : 'Select a node on the canvas'}
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
            {showHistory
              ? 'Live WebSocket execution logs and past workflow run history will be wired here in Stage 5.'
              : 'Click any node to inspect and configure its parameters.'}
          </p>
        </div>
      </aside>
    );
  }

  const nodeType = selectedNode.type as NodeType;
  const meta = NODE_META_MAP[nodeType];

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-border bg-panel">
      <div className="flex h-11 items-center justify-between border-b border-border px-4">
        <div className="flex items-center gap-2">
          <div
            className={`flex h-6 w-6 items-center justify-center rounded-md ${meta.accentBg} ${meta.accentText}`}
          >
            <NodeIcon type={nodeType} className="h-3.5 w-3.5" />
          </div>
          <span className="text-xs font-semibold text-slate-100">
            {meta.title}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onDeleteNode(selectedNode.id)}
          title="Remove node"
          className="rounded p-1 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-400"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        <div>
          <div className="text-[11px] font-medium text-slate-400">Node ID</div>
          <div className="mt-1 rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-slate-300">
            {selectedNode.id}
          </div>
          <p className="mt-1 text-[10px] text-slate-500">
            Reference downstream as{' '}
            <code className="text-indigo-300">
              {`{{${selectedNode.id}.output}}`}
            </code>
          </p>
        </div>

        <div>
          <div className="text-[11px] font-medium text-slate-400">
            Current Configuration
          </div>
          <pre className="mt-1 max-h-60 overflow-auto rounded-lg border border-border bg-canvas p-2.5 font-mono text-[11px] text-slate-300">
            {JSON.stringify(selectedNode.data, null, 2)}
          </pre>
        </div>

        {runtime.output && (
          <div>
            <div className="text-[11px] font-medium text-slate-400">
              Last Output
            </div>
            <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-canvas p-2.5 font-mono text-[11px] text-emerald-300">
              {runtime.output}
            </pre>
          </div>
        )}
      </div>
    </aside>
  );
}
