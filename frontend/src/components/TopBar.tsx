import { useRef, type ChangeEvent } from 'react';
import {
  Download,
  History,
  Loader2,
  Play,
  Plus,
  Save,
  Upload,
  Workflow,
} from 'lucide-react';

interface TopBarProps {
  workflowName: string;
  onChangeName: (name: string) => void;
  isDirty: boolean;
  isSaving: boolean;
  isRunning: boolean;
  showHistory: boolean;
  onToggleHistory: () => void;
  onSave: () => void;
  onRun: () => void;
  onNewWorkflow: () => void;
  onExportJson: () => void;
  onImportJsonFile: (file: File) => void;
  healthStatus: 'checking' | 'ok' | 'error';
}

export function TopBar({
  workflowName,
  onChangeName,
  isDirty,
  isSaving,
  isRunning,
  showHistory,
  onToggleHistory,
  onSave,
  onRun,
  onNewWorkflow,
  onExportJson,
  onImportJsonFile,
  healthStatus,
}: TopBarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onImportJsonFile(file);
    }
    event.target.value = '';
  };

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-panel px-4">
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-400">
            <Workflow className="h-4 w-4" />
          </div>
          <span className="hidden text-sm font-semibold tracking-tight text-white sm:inline">
            FlowForge
          </span>
        </div>

        <span className="h-5 w-px bg-border" />

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={workflowName}
            onChange={(e) => onChangeName(e.target.value)}
            placeholder="Untitled Workflow"
            aria-label="Workflow title"
            className="w-44 rounded-md border border-transparent bg-surface/60 px-2.5 py-1 text-sm font-medium text-slate-100 outline-none transition hover:border-border focus:border-indigo-500 focus:bg-surface sm:w-64"
          />
          {isDirty && (
            <span
              title="Unsaved changes"
              className="h-2 w-2 rounded-full bg-amber-400"
            />
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div className="mr-1 hidden items-center gap-1.5 rounded-full border border-border bg-surface/70 px-2.5 py-1 text-xs md:flex">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              healthStatus === 'ok'
                ? 'bg-emerald-400'
                : healthStatus === 'error'
                  ? 'bg-rose-400'
                  : 'animate-pulse bg-amber-400'
            }`}
          />
          <span className="text-slate-400">
            {healthStatus === 'ok'
              ? 'Ready'
              : healthStatus === 'error'
                ? 'Offline'
                : 'Connecting'}
          </span>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleFileChange}
          className="hidden"
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Import workflow JSON"
          className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:bg-slate-800"
        >
          <Upload className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Import</span>
        </button>

        <button
          type="button"
          onClick={onExportJson}
          title="Export workflow JSON"
          className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:bg-slate-800"
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Export</span>
        </button>

        <button
          type="button"
          onClick={onNewWorkflow}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-500 hover:bg-slate-800"
        >
          <Plus className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">New</span>
        </button>

        <button
          type="button"
          onClick={onSave}
          disabled={isSaving}
          title="Save workflow (Ctrl+S)"
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-slate-100 transition hover:border-indigo-400/60 hover:bg-slate-800 disabled:opacity-50"
        >
          {isSaving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
          ) : (
            <Save className="h-3.5 w-3.5 text-indigo-400" />
          )}
          <span>{isSaving ? 'Saving...' : 'Save'}</span>
        </button>

        <button
          type="button"
          onClick={onRun}
          disabled={isRunning}
          title="Run workflow (Ctrl+Enter)"
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isRunning ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Play className="h-3.5 w-3.5 fill-current" />
          )}
          <span>{isRunning ? 'Running...' : 'Run Workflow'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleHistory}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
            showHistory
              ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-300'
              : 'border-border bg-surface text-slate-300 hover:border-slate-500 hover:bg-slate-800'
          }`}
        >
          <History className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Run History</span>
        </button>
      </div>
    </header>
  );
}
