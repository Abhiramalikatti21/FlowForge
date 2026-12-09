import { useEffect, useRef, useState } from 'react';
import { Check, Code2, Copy, Eye, Maximize2, Trash2 } from 'lucide-react';
import type {
  NodeType,
  OutputNodeData,
  WorkflowNodeData,
  WorkflowRunRecord,
} from '@flowforge/shared';
import { NODE_META_MAP } from '../constants/nodes';
import { useNodeRuntimeState } from '../context/ExecutionContext';
import type { FlowNode } from './CustomNode';
import { MarkdownViewer } from './MarkdownViewer';
import { NodeConfigForm, type UpstreamNodeRef } from './NodeConfigForm';
import { NodeIcon } from './NodeIcon';
import { OutputModal } from './OutputModal';
import { ResizeHandle } from './ResizeHandle';
import { RunHistoryPanel, type LiveLogEntry } from './RunHistoryPanel';

interface RightSidebarProps {
  width: number;
  selectedNode: FlowNode | null;
  upstreamNodes: UpstreamNodeRef[];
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

const INSPECTOR_SPLIT_STORAGE_KEY = 'flowforge.inspectorSplitPercent';
const DEFAULT_INSPECTOR_PERCENT = 54;

function loadSavedInspectorPercent(): number {
  try {
    const raw = localStorage.getItem(INSPECTOR_SPLIT_STORAGE_KEY);
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isFinite(parsed) && parsed >= 20 && parsed <= 85) {
      return parsed;
    }
  } catch {
    // Ignore storage access errors
  }
  return DEFAULT_INSPECTOR_PERCENT;
}

export function RightSidebar({
  width,
  selectedNode,
  upstreamNodes,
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
  const [viewMode, setViewMode] = useState<'preview' | 'raw'>('preview');
  const [expandedOutput, setExpandedOutput] = useState(false);
  const [configPercent, setConfigPercent] = useState<number>(
    loadSavedInspectorPercent
  );
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const runtime = useNodeRuntimeState(selectedNode?.id ?? '');

  useEffect(() => {
    if (!selectedNode) return;
    const isJsonOutput =
      (selectedNode.type === 'output' &&
        (selectedNode.data as OutputNodeData).format === 'json') ||
      selectedNode.type === 'http_fetch' ||
      selectedNode.type === 'ssl_check' ||
      selectedNode.type === 'security_headers' ||
      selectedNode.type === 'dns_lookup' ||
      selectedNode.type === 'secret_scan' ||
      selectedNode.type === 'webhook_notify' ||
      selectedNode.type === 'rag_ingest';
    setViewMode(isJsonOutput ? 'raw' : 'preview');
  }, [selectedNode?.id, selectedNode?.type]);

  useEffect(() => {
    try {
      localStorage.setItem(INSPECTOR_SPLIT_STORAGE_KEY, String(configPercent));
    } catch {
      // Ignore storage access errors
    }
  }, [configPercent]);

  const handleResizeInspector = (deltaPx: number) => {
    const height = bodyRef.current?.clientHeight ?? 0;
    if (height <= 0) return;
    const deltaPercent = (deltaPx / height) * 100;
    setConfigPercent((prev) =>
      Math.min(82, Math.max(20, Number((prev + deltaPercent).toFixed(2))))
    );
  };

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
      <aside
        style={{ width }}
        className="flex shrink-0 flex-col bg-panel"
      >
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
    <aside
      style={{ width }}
      className="flex shrink-0 flex-col bg-panel"
    >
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

      <div ref={bodyRef} className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Top Resizable Config Pane */}
        <div
          style={{ height: `${configPercent}%` }}
          className="min-h-[120px] shrink-0 space-y-4 overflow-y-auto p-4"
        >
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

          <NodeConfigForm
            nodeId={selectedNode.id}
            nodeType={nodeType}
            data={selectedNode.data}
            upstreamNodes={upstreamNodes}
            onChange={(nextData) => onUpdateNodeData(selectedNode.id, nextData)}
          />
        </div>

        <ResizeHandle
          direction="horizontal"
          onResizeDelta={handleResizeInspector}
          onReset={() => setConfigPercent(DEFAULT_INSPECTOR_PERCENT)}
          title="Drag to resize Config & Output Inspector (double-click to reset)"
        />

        {/* Bottom Resizable Output / Error Inspector */}
        <div className="flex min-h-[120px] flex-1 flex-col overflow-hidden p-4">
          <div className="flex shrink-0 items-center justify-between">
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
              {runtime.cached && (
                <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                  Cached
                </span>
              )}
              {runtime.tokenUsage && (
                <span
                  title={`Prompt: ${runtime.tokenUsage.promptTokens} | Completion: ${runtime.tokenUsage.completionTokens}`}
                  className="rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] text-indigo-300"
                >
                  {runtime.tokenUsage.totalTokens} tok
                </span>
              )}
              {runtime.attempts && runtime.attempts > 1 && (
                <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                  {runtime.attempts} attempts
                </span>
              )}
            </div>

            {runtime.output && (
              <div className="flex items-center gap-1">
                <div className="flex overflow-hidden rounded border border-border bg-surface text-[10px]">
                  <button
                    type="button"
                    onClick={() => setViewMode('preview')}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 transition ${
                      viewMode === 'preview'
                        ? 'bg-indigo-500/25 text-indigo-200'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Eye className="h-2.5 w-2.5" />
                    Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('raw')}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 transition ${
                      viewMode === 'raw'
                        ? 'bg-indigo-500/25 text-indigo-200'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Code2 className="h-2.5 w-2.5" />
                    Raw
                  </button>
                </div>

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

                <button
                  type="button"
                  onClick={() => setExpandedOutput(true)}
                  title="Expand output reader"
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-slate-400 transition hover:bg-surface hover:text-white"
                >
                  <Maximize2 className="h-3 w-3" />
                  <span>Expand</span>
                </button>
              </div>
            )}
          </div>

          {runtime.error ? (
            <div className="mt-2 flex-1 overflow-auto rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              {runtime.error}
            </div>
          ) : runtime.output !== undefined ? (
            viewMode === 'preview' && runtime.output.trim().length > 0 ? (
              <div className="mt-2 min-h-0 flex-1 overflow-auto rounded-lg border border-border bg-canvas p-3">
                <MarkdownViewer content={runtime.output} />
              </div>
            ) : (
              <pre className="mt-2 min-h-0 flex-1 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-canvas p-3 font-mono text-[11px] leading-relaxed text-emerald-300">
                {runtime.output || '(empty output)'}
              </pre>
            )
          ) : (
            <p className="mt-2 rounded-lg border border-dashed border-border p-3 text-center text-[11px] text-slate-500">
              Status:{' '}
              <span className="font-mono text-slate-400">{runtime.status}</span>
              . Run the workflow to inspect output here.
            </p>
          )}
        </div>
      </div>

      <OutputModal
        isOpen={expandedOutput && runtime.output !== undefined}
        title={selectedNode.data.label || meta.title}
        nodeId={selectedNode.id}
        output={runtime.output ?? ''}
        initialViewMode={viewMode}
        durationMs={runtime.durationMs}
        cached={runtime.cached}
        attempts={runtime.attempts}
        tokenUsage={runtime.tokenUsage}
        onClose={() => setExpandedOutput(false)}
      />
    </aside>
  );
}
