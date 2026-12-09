import { useEffect, useState } from 'react';
import { Workflow } from 'lucide-react';
import type { NodeType } from '@flowforge/shared';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';

const CORE_NODES: NodeType[] = [
  'input',
  'http_fetch',
  'llm_generate',
  'extractor',
  'condition',
  'output',
];

export default function App() {
  const [health, setHealth] = useState<'checking' | 'ok' | 'error'>('checking');

  useEffect(() => {
    fetch(`${API_URL}/health`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Unhealthy'))))
      .then((data) => {
        setHealth(data.status === 'ok' ? 'ok' : 'error');
      })
      .catch(() => {
        setHealth('error');
      });
  }, []);

  return (
    <div className="flex h-screen flex-col bg-canvas text-slate-100">
      <header className="flex h-14 items-center justify-between border-b border-border bg-panel px-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-400">
            <Workflow className="h-4 w-4" />
          </div>
          <span className="text-sm font-semibold tracking-tight">FlowForge</span>
          <span className="rounded bg-surface px-2 py-0.5 text-xs text-slate-400">
            Stage 1 Foundation
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span
            className={`h-2 w-2 rounded-full ${
              health === 'ok'
                ? 'bg-emerald-400'
                : health === 'error'
                  ? 'bg-rose-400'
                  : 'animate-pulse bg-amber-400'
            }`}
          />
          <span className="text-slate-300">
            API &amp; DB:{' '}
            {health === 'ok'
              ? 'Connected'
              : health === 'error'
                ? 'Disconnected'
                : 'Checking...'}
          </span>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center p-6">
        <div className="max-w-md rounded-xl border border-border bg-panel p-6 text-center shadow-xl">
          <h1 className="text-lg font-semibold text-white">
            FlowForge Workspace Ready
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            Monorepo, PostgreSQL schema, and shared TypeScript contracts for{' '}
            {CORE_NODES.length} core node types are initialized.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-1.5">
            {CORE_NODES.map((node) => (
              <span
                key={node}
                className="rounded-md border border-border bg-surface px-2 py-1 font-mono text-xs text-slate-300"
              >
                {node}
              </span>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
