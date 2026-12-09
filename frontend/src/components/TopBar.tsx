import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Cpu,
  Database,
  Download,
  History,
  Loader2,
  Play,
  Plus,
  Save,
  Square,
  Upload,
  Webhook,
  Workflow,
} from 'lucide-react';
import { GEMINI_MODEL_PRESETS } from '@flowforge/shared';

interface TopBarProps {
  workflowName: string;
  activeWorkflowId: string | null;
  onChangeName: (name: string) => void;
  selectedModel: string;
  onChangeModel: (model: string) => void;
  isDirty: boolean;
  isSaving: boolean;
  isRunning: boolean;
  showHistory: boolean;
  onToggleHistory: () => void;
  onSave: () => void;
  onRun: () => void;
  onCancelRun: () => void;
  onNewWorkflow: () => void;
  onOpenWebhookModal: () => void;
  onOpenKnowledgeModal: () => void;
  onExportJson: () => void;
  onImportJsonFile: (file: File) => void;
  healthStatus: 'checking' | 'ok' | 'error';
}

const PRESET_SET = new Set<string>(GEMINI_MODEL_PRESETS);

export function TopBar({
  workflowName,
  activeWorkflowId,
  onChangeName,
  selectedModel,
  onChangeModel,
  isDirty,
  isSaving,
  isRunning,
  showHistory,
  onToggleHistory,
  onSave,
  onRun,
  onCancelRun,
  onNewWorkflow,
  onOpenWebhookModal,
  onOpenKnowledgeModal,
  onExportJson,
  onImportJsonFile,
  healthStatus,
}: TopBarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [customMode, setCustomMode] = useState(
    () => selectedModel !== '' && !PRESET_SET.has(selectedModel)
  );
  const [customDraft, setCustomDraft] = useState(selectedModel);

  useEffect(() => {
    if (selectedModel === '' || PRESET_SET.has(selectedModel)) {
      setCustomMode(false);
    } else {
      setCustomMode(true);
      setCustomDraft(selectedModel);
    }
  }, [selectedModel]);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onImportJsonFile(file);
    }
    event.target.value = '';
  };

  const selectValue = customMode ? '__custom__' : selectedModel;

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border bg-panel px-4">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-400">
            <Workflow className="h-4 w-4" />
          </div>
          <span className="hidden text-sm font-semibold tracking-tight text-white sm:inline">
            FlowForge
          </span>
        </div>

        <span className="h-5 w-px bg-border" />

        <div className="flex min-w-0 items-center gap-2">
          <input
            type="text"
            value={workflowName}
            onChange={(e) => onChangeName(e.target.value)}
            placeholder="Untitled Workflow"
            aria-label="Workflow title"
            className="w-36 rounded-md border border-transparent bg-surface/60 px-2.5 py-1 text-sm font-medium text-slate-100 outline-none transition hover:border-border focus:border-indigo-500 focus:bg-surface sm:w-52"
          />
          {isDirty && (
            <span
              title="Unsaved changes"
              className="h-2 w-2 shrink-0 rounded-full bg-amber-400"
            />
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <div className="mr-1 hidden items-center gap-1.5 rounded-full border border-border bg-surface/70 px-2.5 py-1 text-xs 2xl:flex">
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

        {/* Global / Live Mid-Run Gemini Model Picker */}
        <div
          title={
            isRunning
              ? 'Switch Gemini model live for the next topological wave'
              : 'Select Gemini model override before running'
          }
          className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-xs ${
            isRunning
              ? 'border-indigo-500/60 bg-indigo-500/10'
              : 'border-border bg-surface'
          }`}
        >
          <Cpu className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
          <select
            aria-label="Run model override"
            value={selectValue}
            onChange={(e) => {
              const val = e.target.value;
              if (val === '__custom__') {
                setCustomMode(true);
              } else {
                setCustomMode(false);
                onChangeModel(val);
              }
            }}
            className="bg-transparent text-xs text-slate-200 outline-none"
          >
            <option value="" className="bg-panel text-slate-200">
              Default (Env)
            </option>
            {GEMINI_MODEL_PRESETS.map((modelId) => (
              <option
                key={modelId}
                value={modelId}
                className="bg-panel text-slate-200"
              >
                {modelId}
              </option>
            ))}
            <option value="__custom__" className="bg-panel text-indigo-300">
              Custom model...
            </option>
          </select>

          {customMode && (
            <input
              type="text"
              value={customDraft}
              onChange={(e) => setCustomDraft(e.target.value)}
              onBlur={() => onChangeModel(customDraft.trim())}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  onChangeModel(customDraft.trim());
                }
              }}
              placeholder="model-id"
              className="w-28 rounded border border-border bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-slate-100 outline-none focus:border-indigo-500"
            />
          )}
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
          onClick={onOpenKnowledgeModal}
          title="Knowledge Base & Runtime Metrics"
          className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-purple-300 transition hover:border-purple-500/60 hover:bg-slate-800"
        >
          <Database className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Knowledge</span>
        </button>

        <button
          type="button"
          onClick={onOpenWebhookModal}
          title={
            activeWorkflowId
              ? `Webhook Trigger: ${window.location.origin}/api/hooks/${activeWorkflowId}`
              : 'Save & open Webhook Trigger tester'
          }
          className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-cyan-300 transition hover:border-cyan-500/60 hover:bg-slate-800"
        >
          <Webhook className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Webhook</span>
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Import workflow JSON"
          className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:bg-slate-800"
        >
          <Upload className="h-3.5 w-3.5" />
          <span className="hidden 2xl:inline">Import</span>
        </button>

        <button
          type="button"
          onClick={onExportJson}
          title="Export workflow JSON"
          className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:bg-slate-800"
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden 2xl:inline">Export</span>
        </button>

        <button
          type="button"
          onClick={onNewWorkflow}
          className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-500 hover:bg-slate-800"
        >
          <Plus className="h-3.5 w-3.5" />
          <span className="hidden md:inline">New</span>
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

        {isRunning ? (
          <button
            type="button"
            onClick={onCancelRun}
            title="Cancel active run"
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-rose-500"
          >
            <Square className="h-3 w-3 fill-current" />
            <span>Stop Run</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onRun}
            title="Run workflow (Ctrl+Enter)"
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>Run Workflow</span>
          </button>
        )}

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
          <span className="hidden lg:inline">Run History</span>
        </button>
      </div>
    </header>
  );
}
