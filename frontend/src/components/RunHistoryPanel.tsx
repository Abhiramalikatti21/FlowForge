import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  History,
  Loader2,
  RefreshCw,
  SkipForward,
  XCircle,
} from 'lucide-react';
import type { WorkflowRunRecord } from '@flowforge/shared';
import { ResizeHandle } from './ResizeHandle';

export interface LiveLogEntry {
  id: string;
  nodeId: string;
  type:
    | 'start'
    | 'retry'
    | 'success'
    | 'skipped'
    | 'error'
    | 'complete'
    | 'model';
  message: string;
  durationMs?: number;
  timestamp: string;
}

interface RunHistoryPanelProps {
  liveLogs: LiveLogEntry[];
  isRunning: boolean;
  runs: WorkflowRunRecord[];
  selectedRunId: string | null;
  onSelectRun: (run: WorkflowRunRecord) => void;
  onClearSelectedRun: () => void;
}

const STREAM_SPLIT_STORAGE_KEY = 'flowforge.streamSplitPercent';
const DEFAULT_STREAM_PERCENT = 38;

function loadSavedStreamPercent(): number {
  try {
    const raw = localStorage.getItem(STREAM_SPLIT_STORAGE_KEY);
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isFinite(parsed) && parsed >= 15 && parsed <= 85) {
      return parsed;
    }
  } catch {
    // Ignore storage access errors
  }
  return DEFAULT_STREAM_PERCENT;
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function getRunDurationMs(run: WorkflowRunRecord): number | null {
  if (!run.completed_at) return null;
  return Math.max(
    0,
    new Date(run.completed_at).getTime() - new Date(run.started_at).getTime()
  );
}

function RunStatusBadge({ status }: { status: WorkflowRunRecord['status'] }) {
  if (status === 'completed') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
        <CheckCircle2 className="h-3 w-3" />
        completed
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-medium text-rose-300">
        <XCircle className="h-3 w-3" />
        failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/15 px-2 py-0.5 text-[10px] font-medium text-blue-300">
      <Loader2 className="h-3 w-3 animate-spin" />
      running
    </span>
  );
}

export function RunHistoryPanel({
  liveLogs,
  isRunning,
  runs,
  selectedRunId,
  onSelectRun,
  onClearSelectedRun,
}: RunHistoryPanelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [streamPercent, setStreamPercent] = useState<number>(
    loadSavedStreamPercent
  );

  useEffect(() => {
    try {
      localStorage.setItem(STREAM_SPLIT_STORAGE_KEY, String(streamPercent));
    } catch {
      // Ignore storage access errors
    }
  }, [streamPercent]);

  const handleResizeDelta = (deltaPx: number) => {
    const height = containerRef.current?.clientHeight ?? 0;
    if (height <= 0) return;
    const deltaPercent = (deltaPx / height) * 100;
    setStreamPercent((prev) =>
      Math.min(82, Math.max(15, Number((prev + deltaPercent).toFixed(2))))
    );
  };

  const selectedRun = runs.find((r) => r.id === selectedRunId) ?? null;

  return (
    <div ref={containerRef} className="flex flex-1 flex-col overflow-hidden">
      {/* Live Execution Log Stream */}
      <section
        style={{ height: `${streamPercent}%` }}
        className="flex min-h-[88px] shrink-0 flex-col overflow-hidden"
      >
        <div className="flex shrink-0 items-center justify-between px-4 py-2.5">
          <div className="flex items-center gap-1.5">
            <Activity
              className={`h-3.5 w-3.5 ${
                isRunning ? 'animate-pulse text-blue-400' : 'text-slate-400'
              }`}
            />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Live Execution Stream
            </span>
          </div>
          {isRunning && (
            <span className="rounded bg-blue-500/15 px-1.5 py-0.5 text-[10px] text-blue-300">
              streaming
            </span>
          )}
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto px-4 pb-3">
          {liveLogs.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-3 text-center text-[11px] text-slate-500">
              Click <span className="text-slate-300">Run Workflow</span> to
              stream live node events.
            </p>
          ) : (
            liveLogs.map((log) => (
              <div
                key={log.id}
                className="flex items-start gap-2 rounded-lg border border-border/70 bg-surface/60 px-2.5 py-1.5 text-[11px]"
              >
                <span className="mt-0.5 shrink-0">
                  {log.type === 'start' && (
                    <Loader2 className="h-3 w-3 animate-spin text-blue-400" />
                  )}
                  {log.type === 'retry' && (
                    <RefreshCw className="h-3 w-3 text-amber-400" />
                  )}
                  {log.type === 'success' && (
                    <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                  )}
                  {log.type === 'skipped' && (
                    <SkipForward className="h-3 w-3 text-slate-400" />
                  )}
                  {log.type === 'error' && (
                    <XCircle className="h-3 w-3 text-rose-400" />
                  )}
                  {log.type === 'complete' && (
                    <Activity className="h-3 w-3 text-indigo-400" />
                  )}
                  {log.type === 'model' && (
                    <RefreshCw className="h-3 w-3 text-cyan-400" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate font-mono text-[10px] font-semibold text-slate-200">
                      {log.nodeId}
                    </span>
                    <span className="shrink-0 text-[10px] text-slate-500">
                      {log.durationMs !== undefined
                        ? `${log.durationMs}ms`
                        : formatTime(log.timestamp)}
                    </span>
                  </div>
                  <p className="mt-0.5 break-words text-[10px] text-slate-400">
                    {log.message}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      <ResizeHandle
        direction="horizontal"
        onResizeDelta={handleResizeDelta}
        onReset={() => setStreamPercent(DEFAULT_STREAM_PERCENT)}
        title="Drag to resize Live Execution Stream & Run History (double-click to reset)"
      />

      {/* Past Run History */}
      <section className="flex min-h-[120px] flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 items-center justify-between px-4 py-2.5">
          <div className="flex items-center gap-1.5">
            <History className="h-3.5 w-3.5 text-slate-400" />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Run History
            </span>
          </div>
          {selectedRun && (
            <button
              type="button"
              onClick={onClearSelectedRun}
              className="text-[10px] font-medium text-indigo-400 hover:text-indigo-300"
            >
              Clear selection
            </button>
          )}
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto px-4 pb-4">
          {runs.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-3 text-center text-[11px] text-slate-500">
              No past runs recorded for this workflow yet.
            </p>
          ) : (
            runs.map((run) => {
              const durationMs = getRunDurationMs(run);
              const totalTokens = run.node_logs.reduce(
                (sum, log) => sum + (log.tokenUsage?.totalTokens ?? 0),
                0
              );
              const isSelected = run.id === selectedRunId;

              return (
                <div
                  key={run.id}
                  className={`rounded-lg border transition ${
                    isSelected
                      ? 'border-indigo-500/70 bg-indigo-500/10'
                      : 'border-border bg-surface/40 hover:border-slate-500'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectRun(run)}
                    className="w-full p-2.5 text-left"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <RunStatusBadge status={run.status} />
                      <div className="flex items-center gap-2">
                        {totalTokens > 0 && (
                          <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[9px] text-indigo-300">
                            {totalTokens} tok
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                          <Clock className="h-3 w-3" />
                          {durationMs !== null ? `${durationMs}ms` : '—'}
                        </span>
                      </div>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
                      <span>{new Date(run.started_at).toLocaleString()}</span>
                      <span>{run.node_logs.length} steps</span>
                    </div>
                  </button>

                  {isSelected && run.node_logs.length > 0 && (
                    <div className="space-y-1.5 border-t border-border/70 px-2.5 py-2">
                      {run.node_logs.map((log, idx) => (
                        <div
                          key={`${log.nodeId}-${idx}`}
                          className="rounded border border-border/60 bg-canvas/80 p-2 text-[10px]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-slate-200">
                              {log.nodeId}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {log.cached && (
                                <span className="rounded bg-cyan-500/15 px-1 py-0.5 font-mono text-[9px] text-cyan-300">
                                  Cached
                                </span>
                              )}
                              {log.tokenUsage && (
                                <span
                                  title={`Prompt: ${log.tokenUsage.promptTokens} | Completion: ${log.tokenUsage.completionTokens}`}
                                  className="rounded bg-indigo-500/15 px-1 py-0.5 font-mono text-[9px] text-indigo-300"
                                >
                                  {log.tokenUsage.totalTokens} tok
                                </span>
                              )}
                              <span
                                className={
                                  log.status === 'success'
                                    ? 'text-emerald-400'
                                    : log.status === 'error'
                                      ? 'text-rose-400'
                                      : 'text-slate-400'
                                }
                              >
                                {log.status}
                                {log.durationMs !== undefined
                                  ? ` (${log.durationMs}ms)`
                                  : ''}
                                {log.attempts && log.attempts > 1
                                  ? ` · ${log.attempts}x`
                                  : ''}
                              </span>
                            </div>
                          </div>
                          {log.output && (
                            <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap font-mono text-[10px] leading-relaxed text-slate-300">
                              {log.output}
                            </pre>
                          )}
                          {log.error && (
                            <p className="mt-1 text-rose-300">{log.error}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
