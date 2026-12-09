import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  variant: ToastVariant;
  title: string;
  message?: string;
}

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

function getVariantClasses(variant: ToastVariant): string {
  switch (variant) {
    case 'success':
      return 'border-emerald-500/50 bg-panel/95 text-emerald-200';
    case 'error':
      return 'border-rose-500/60 bg-panel/95 text-rose-200';
    case 'warning':
      return 'border-amber-500/50 bg-panel/95 text-amber-200';
    case 'info':
      return 'border-indigo-500/50 bg-panel/95 text-slate-200';
  }
}

function ToastIcon({ variant }: { variant: ToastVariant }) {
  switch (variant) {
    case 'success':
      return <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />;
    case 'error':
      return <XCircle className="h-4 w-4 shrink-0 text-rose-400" />;
    case 'warning':
      return <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />;
    case 'info':
      return <Info className="h-4 w-4 shrink-0 text-indigo-400" />;
  }
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) {
    return null;
  }

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="alert"
          className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border p-3 shadow-2xl backdrop-blur ${getVariantClasses(
            toast.variant
          )}`}
        >
          <div className="mt-0.5">
            <ToastIcon variant={toast.variant} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-white">{toast.title}</div>
            {toast.message && (
              <p className="mt-0.5 break-words text-[11px] leading-relaxed text-slate-300">
                {toast.message}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label="Dismiss notification"
            className="rounded p-0.5 text-slate-400 transition hover:bg-surface hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
