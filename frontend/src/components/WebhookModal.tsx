import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Copy, Loader2, Send, Webhook, X } from 'lucide-react';
import { API_URL, api } from '../api/client';

interface WebhookModalProps {
  isOpen: boolean;
  workflowId: string | null;
  workflowName: string;
  onClose: () => void;
  onTriggered: (runId: string, workflowId: string) => void;
  onNotify: (
    variant: 'success' | 'error' | 'info',
    title: string,
    message?: string
  ) => void;
}

const DEFAULT_PAYLOAD = JSON.stringify(
  {
    event: 'feedback_received',
    text: 'Found a bug when exporting workflow JSON — returns 500 error.',
  },
  null,
  2
);

export function WebhookModal({
  isOpen,
  workflowId,
  workflowName,
  onClose,
  onTriggered,
  onNotify,
}: WebhookModalProps) {
  const [payloadDraft, setPayloadDraft] = useState(DEFAULT_PAYLOAD);
  const [payloadError, setPayloadError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedCurl, setCopiedCurl] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const webhookBaseUrl = API_URL || window.location.origin;
  const webhookUrl = workflowId
    ? `${webhookBaseUrl}/api/hooks/${workflowId}`
    : '';
  const compactPayload = (() => {
    try {
      return JSON.stringify(JSON.parse(payloadDraft));
    } catch {
      return '{"text":"Hello FlowForge"}';
    }
  })();
  const curlCommand = `curl -X POST "${webhookUrl}" \\\n  -H "Content-Type: application/json" \\\n  -d '${compactPayload.replace(/'/g, "'\\''")}'`;

  const handleCopy = async (text: string, which: 'url' | 'curl') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'url') {
        setCopiedUrl(true);
        setTimeout(() => setCopiedUrl(false), 1500);
      } else {
        setCopiedCurl(true);
        setTimeout(() => setCopiedCurl(false), 1500);
      }
    } catch {
      onNotify('info', 'Copy text manually', text);
    }
  };

  const handleSendTest = async () => {
    if (!workflowId) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(payloadDraft);
      setPayloadError(null);
    } catch {
      setPayloadError('Test payload must be valid JSON.');
      return;
    }

    setSending(true);
    try {
      const res = await api.triggerWebhook(workflowId, parsed);
      onNotify(
        'info',
        'Webhook triggered (202 Accepted)',
        `Run ${res.runId.slice(0, 8)}... started via webhook.`
      );
      onClose();
      onTriggered(res.runId, workflowId);
    } catch (err) {
      onNotify(
        'error',
        'Webhook trigger failed',
        err instanceof Error ? err.message : 'Request failed.'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && workflowId && (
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
            aria-label="Webhook Trigger"
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-panel shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-400">
              <Webhook className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">
                External Webhook Trigger
              </h2>
              <p className="truncate text-[11px] text-slate-400">
                {workflowName} · injects JSON body into the Input node
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-surface hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Endpoint URL */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-300">
                POST Endpoint URL
              </span>
              <button
                type="button"
                onClick={() => void handleCopy(webhookUrl, 'url')}
                className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:text-cyan-200"
              >
                {copiedUrl ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" />
                    <span className="text-emerald-400">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>Copy URL</span>
                  </>
                )}
              </button>
            </div>
            <div className="select-all break-all rounded-lg border border-border bg-canvas px-3 py-2 font-mono text-xs text-cyan-300">
              {webhookUrl}
            </div>
          </div>

          {/* Test Payload */}
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-300">
              Test JSON Payload
            </label>
            <textarea
              rows={5}
              value={payloadDraft}
              onChange={(e) => {
                setPayloadDraft(e.target.value);
                setPayloadError(null);
              }}
              className="w-full rounded-lg border border-border bg-canvas p-2.5 font-mono text-xs text-slate-100 outline-none focus:border-cyan-500"
            />
            {payloadError && (
              <p className="mt-1 text-[11px] text-rose-400">{payloadError}</p>
            )}
          </div>

          {/* cURL Snippet */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-300">
                cURL Example
              </span>
              <button
                type="button"
                onClick={() => void handleCopy(curlCommand, 'curl')}
                className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white"
              >
                {copiedCurl ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" />
                    <span className="text-emerald-400">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>Copy cURL</span>
                  </>
                )}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-lg border border-border bg-canvas p-2.5 font-mono text-[11px] text-slate-300">
              {curlCommand}
            </pre>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={sending}
            onClick={() => void handleSendTest()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-cyan-500 disabled:opacity-60"
          >
            {sending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            <span>{sending ? 'Sending...' : 'Send Test Webhook'}</span>
          </button>
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
