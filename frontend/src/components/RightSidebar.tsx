import { useState } from 'react';
import { Check, Copy, Trash2 } from 'lucide-react';
import type {
  NodeType,
  WorkflowNodeData,
  WorkflowRunRecord,
} from '@flowforge/shared';
import { NODE_META_MAP } from '../constants/nodes';
import { useNodeRuntimeState } from '../context/ExecutionContext';
import type { FlowNode } from './CustomNode';
import { NodeConfigForm } from './NodeConfigForm';
import { NodeIcon } from './NodeIcon';
import { RunHistoryPanel, type LiveLogEntry } from './RunHistoryPanel';

interface RightSidebarProps {
  selectedNode: FlowNode | null;
  showHistory: boolean;
  onUpdateNodeData: (nodeId: string, nextData: WorkflowNodeData) => void;
  onDeleteNode: (nodeId: string) => void;
  liveLogs: LiveLogEntry[];
  isRunning: boolean;
  runs: WorkflowRunRecord[];
  selectedRunId: string | null;
  onSelectRun: (run: WorkflowRunRecord) => void;
  onClearSelectedRun: () => void;
}

export function RightSidebar({
  selectedNode,
  showHistory,
  onUpdateNodeData,
  onDeleteNode,
  liveLogs,
  isRunning,
  runs,
  selectedRunId,
  onSelectRun,
  onClearSelectedRun,
}: RightSidebarProps) {
  const [copied, setCopied] = useState(false);
  const runtime = useNodeRuntimeState(selectedNode?.id ?? '');

  const handleCopyOutput = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard permission failures
    }
  };

  if (showHistory || !selectedNode) {
    return (
      <aside className="flex w-80 shrink-0 flex-col border-l border-border bg-panel lg:w-96">
        <div className="flex h-11 shrink-0 items-center justify-between border-b border-border px-4">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Execution &amp; History
          </span>
          {selectedNode && (
            <span className="text-[10px] text-slate-500">
              Toggle History to edit node
            </span>
          )}
        </div>

        <RunHistoryPanel
          liveLogs={liveLogs}
          isRunning={isRunning}
          runs={runs}
          selectedRunId={selectedRunId}
          onSelectRun={onSelectRun}
          onClearSelectedRun={onClearSelectedRun}
        />
      </aside>
    );
  }

  const nodeType = selectedNode.type as NodeType;
  const meta = NODE_META_MAP[nodeType];

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-border bg-panel lg:w-96">
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-border px-4">
        <div className="flex min-w-0 items-center gap-2">
          <div
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${meta.accentBg} ${meta.accentText}`}
          >
            <NodeIcon type={nodeType} className="h-3.5 w-3.5" />
          </div>
          <span className="truncate text-xs font-semibold text-slate-100">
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

      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        {/* Node ID & Template Reference */}
        <div className="rounded-lg border border-border/80 bg-surface/50 px-3 py-2">
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span>Node ID</span>
            <span className="font-mono text-indigo-300">
              {`{{${selectedNode.id}.output}}`}
            </span>
          </div>
          <div className="mt-0.5 font-mono text-xs font-medium text-slate-200">
            {selectedNode.id}
          </div>
        </div>

        {/* Dynamic Node Configuration Form */}
        <NodeConfigForm
          nodeId={selectedNode.id}
          nodeType={nodeType}
          data={selectedNode.data}
          onChange={(nextData) => onUpdateNodeData(selectedNode.id, nextData)}
        />

        {/* Execution Output / Error Preview */}
        <div className="border-t border-border pt-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {nodeType === 'output'
                  ? 'Final Output Inspector'
                  : 'Last Execution Output'}
              </span>
              {runtime.durationMs !== undefined && (
                <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                  {runtime.durationMs}ms
                </span>
              )}
            </div>

            {runtime.output && (
              <button
                type="button"
                onClick={() => void handleCopyOutput(runtime.output!)}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-slate-400 transition hover:bg-surface hover:text-white"
              >
                {copied ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" />
                    <span className="text-emerald-400">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            )}
          </div>

          {runtime.error ? (
            <div className="mt-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              {runtime.error}
            </div>
          ) : runtime.output !== undefined ? (
            <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-canvas p-3 font-mono text-[11px] leading-relaxed text-emerald-300">
              {runtime.output || '(empty output)'}
            </pre>
          ) : (
            <p className="mt-2 rounded-lg border border-dashed border-border p-3 text-center text-[11px] text-slate-500">
              Status: <span className="font-mono text-slate-400">{runtime.status}</span>
              . Run the workflow to inspect output here.
            </p>
          )}
        </div>
      </div>
    </aside>
  );
}
