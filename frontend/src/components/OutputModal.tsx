import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Code2, Copy, Eye, X } from 'lucide-react';
import type { TokenUsage } from '@flowforge/shared';
import { MarkdownViewer } from './MarkdownViewer';

interface OutputModalProps {
  isOpen: boolean;
  title: string;
  nodeId: string;
  output: string;
  initialViewMode: 'preview' | 'raw';
  durationMs?: number;
  cached?: boolean;
  attempts?: number;
  tokenUsage?: TokenUsage;
  onClose: () => void;
}

export function OutputModal({
  isOpen,
  title,
  nodeId,
  output,
  initialViewMode,
  durationMs,
  cached,
  attempts,
  tokenUsage,
  onClose,
}: OutputModalProps) {
  const [viewMode, setViewMode] = useState<'preview' | 'raw'>(initialViewMode);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setViewMode(initialViewMode);
  }, [initialViewMode, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(output);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard failures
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Expanded Output Reader"
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-border bg-panel shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-sm font-semibold text-white">
                    {title}
                  </h2>
                  <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                    {nodeId}
                  </span>
                  {durationMs !== undefined && (
                    <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                      {durationMs}ms
                    </span>
                  )}
                  {cached && (
                    <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                      Cached
                    </span>
                  )}
                  {tokenUsage && (
                    <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] text-indigo-300">
                      {tokenUsage.totalTokens} tok ({tokenUsage.promptTokens} in /{' '}
                      {tokenUsage.completionTokens} out)
                    </span>
                  )}
                  {attempts && attempts > 1 && (
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                      {attempts} attempts
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex overflow-hidden rounded-lg border border-border bg-surface text-xs">
                  <button
                    type="button"
                    onClick={() => setViewMode('preview')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 transition ${
                      viewMode === 'preview'
                        ? 'bg-indigo-500/25 text-indigo-200'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('raw')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 transition ${
                      viewMode === 'raw'
                        ? 'bg-indigo-500/25 text-indigo-200'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Code2 className="h-3.5 w-3.5" />
                    Raw
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1 text-xs font-medium text-slate-200 transition hover:border-slate-500 hover:text-white"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span className="text-emerald-400">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </>
                  )}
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
            <div className="flex-1 overflow-y-auto bg-canvas p-5">
              {viewMode === 'preview' && output.trim().length > 0 ? (
                <div className="mx-auto max-w-3xl text-sm">
                  <MarkdownViewer content={output} />
                </div>
              ) : (
                <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-emerald-300">
                  {output || '(empty output)'}
                </pre>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
