import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  Cpu,
  Database,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  api,
  type KnowledgeCollectionDto,
  type MetricsSnapshotDto,
} from '../api/client';

interface KnowledgeMetricsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNotify: (
    variant: 'success' | 'error' | 'info',
    title: string,
    message?: string
  ) => void;
}

export function KnowledgeMetricsModal({
  isOpen,
  onClose,
  onNotify,
}: KnowledgeMetricsModalProps) {
  const [metrics, setMetrics] = useState<MetricsSnapshotDto | null>(null);
  const [collections, setCollections] = useState<KnowledgeCollectionDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [deletingName, setDeletingName] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [m, c] = await Promise.all([
        api.getMetrics(),
        api.listKnowledgeCollections(),
      ]);
      setMetrics(m);
      setCollections(c);
    } catch (err) {
      onNotify(
        'error',
        'Failed to load observability data',
        err instanceof Error ? err.message : 'Network error.'
      );
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    if (!isOpen) return;
    void loadData();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, loadData, onClose]);

  const handleDeleteCollection = async (collection: string) => {
    setDeletingName(collection);
    try {
      const res = await api.deleteKnowledgeCollection(collection);
      setCollections((curr) => curr.filter((c) => c.collection !== collection));
      onNotify(
        'info',
        'Collection deleted',
        `Removed ${res.deleted} chunk(s) from "${collection}".`
      );
    } catch (err) {
      onNotify(
        'error',
        'Delete failed',
        err instanceof Error ? err.message : 'Could not delete collection.'
      );
    } finally {
      setDeletingName(null);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Knowledge Base and Observability"
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-panel shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-purple-500/15 text-purple-400">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">
                Knowledge Base &amp; Observability
              </h2>
              <p className="text-[11px] text-slate-400">
                PostgreSQL RAG collections &amp; live runtime metrics
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs text-slate-300 transition hover:border-slate-500 hover:text-white disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`}
              />
              Refresh
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-surface hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Metrics Grid */}
          <section>
            <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Runtime Metrics
            </h3>
            {metrics ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-border bg-surface/60 p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                    <Activity className="h-3.5 w-3.5 text-indigo-400" />
                    <span>Workflow Runs</span>
                  </div>
                  <div className="mt-1.5 text-xl font-bold text-white">
                    {metrics.runs.total}
                  </div>
                  <div className="mt-1 text-[10px] text-slate-400">
                    <span className="text-emerald-400">
                      {metrics.runs.completed} ok
                    </span>{' '}
                    ·{' '}
                    <span className="text-rose-400">
                      {metrics.runs.failed} err
                    </span>
                    {metrics.runs.cancelled > 0
                      ? ` · ${metrics.runs.cancelled} stop`
                      : ''}
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-surface/60 p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                    <Cpu className="h-3.5 w-3.5 text-sky-400" />
                    <span>LLM Tokens</span>
                  </div>
                  <div className="mt-1.5 text-xl font-bold text-white">
                    {metrics.tokens.total.toLocaleString()}
                  </div>
                  <div className="mt-1 text-[10px] text-slate-400">
                    {metrics.tokens.prompt} in · {metrics.tokens.completion} out
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-surface/60 p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                    <Zap className="h-3.5 w-3.5 text-amber-400" />
                    <span>Node Executions</span>
                  </div>
                  <div className="mt-1.5 text-xl font-bold text-white">
                    {metrics.nodes.executions}
                  </div>
                  <div className="mt-1 text-[10px] text-slate-400">
                    {metrics.nodes.retries} retries · avg{' '}
                    {metrics.runs.avgDurationMs}ms
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-surface/60 p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                    <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
                    <span>SSRF Blocked</span>
                  </div>
                  <div className="mt-1.5 text-xl font-bold text-white">
                    {metrics.security.ssrfBlocked}
                  </div>
                  <div className="mt-1 text-[10px] text-slate-400">
                    Private/metadata blocks
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-center py-6 text-xs text-slate-400">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Loading metrics...
              </div>
            )}
          </section>

          {/* RAG Knowledge Collections */}
          <section>
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Ingested RAG Collections ({collections.length})
              </h3>
            </div>

            {collections.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-canvas/50 p-5 text-center text-xs text-slate-400">
                No RAG collections ingested yet. Run the{' '}
                <span className="text-indigo-300">
                  RAG Knowledge Base Ingest
                </span>{' '}
                starter template to populate chunks here.
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-border bg-canvas">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-surface/70 text-[10px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-3.5 py-2.5">Collection</th>
                      <th className="px-3.5 py-2.5">Chunks</th>
                      <th className="px-3.5 py-2.5">Last Updated</th>
                      <th className="px-3.5 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {collections.map((item) => (
                      <tr key={item.collection} className="hover:bg-surface/40">
                        <td className="px-3.5 py-2.5 font-mono font-medium text-purple-300">
                          {item.collection}
                        </td>
                        <td className="px-3.5 py-2.5 text-slate-300">
                          {item.chunkCount}
                        </td>
                        <td className="px-3.5 py-2.5 text-slate-400">
                          {new Date(item.updatedAt).toLocaleString()}
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          <button
                            type="button"
                            disabled={deletingName === item.collection}
                            onClick={() =>
                              void handleDeleteCollection(item.collection)
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
                          >
                            {deletingName === item.collection ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Trash2 className="h-3 w-3" />
                            )}
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
