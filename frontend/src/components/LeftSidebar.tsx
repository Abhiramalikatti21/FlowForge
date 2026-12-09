import type { DragEvent } from 'react';
import { FolderOpen, GripVertical, Sparkles, Trash2 } from 'lucide-react';
import type { NodeType, WorkflowRecord } from '@flowforge/shared';
import type { StarterTemplateDto } from '../api/client';
import { NODE_PALETTE } from '../constants/nodes';
import { NodeIcon } from './NodeIcon';

interface LeftSidebarProps {
  width: number;
  workflows: WorkflowRecord[];
  templates: StarterTemplateDto[];
  activeWorkflowId: string | null;
  onSelectWorkflow: (workflow: WorkflowRecord) => void;
  onDeleteWorkflow: (id: string) => void;
  onLoadTemplate: (template: StarterTemplateDto) => void;
  onQuickAddNode: (type: NodeType) => void;
}

export function LeftSidebar({
  width,
  workflows,
  templates,
  activeWorkflowId,
  onSelectWorkflow,
  onDeleteWorkflow,
  onLoadTemplate,
  onQuickAddNode,
}: LeftSidebarProps) {
  const handleDragStart = (event: DragEvent<HTMLDivElement>, type: NodeType) => {
    event.dataTransfer.setData('application/flowforge-node', type);
    event.dataTransfer.effectAllowed = 'move';
  };

  return (
    <aside
      style={{ width }}
      className="flex shrink-0 flex-col bg-panel"
    >
      <div className="flex-1 overflow-y-auto p-3 space-y-5">
        {/* Draggable Node Palette */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Core Nodes
            </h2>
            <span className="text-[10px] text-slate-500">Drag or click</span>
          </div>

          <div className="space-y-1.5">
            {NODE_PALETTE.filter((n) => n.category === 'core').map((node) => (
              <div
                key={node.type}
                draggable
                onDragStart={(e) => handleDragStart(e, node.type)}
                onClick={() => onQuickAddNode(node.type)}
                title="Drag onto canvas or click to add"
                className="group flex cursor-grab items-center gap-2.5 rounded-lg border border-border bg-surface/70 px-2.5 py-2 transition hover:border-slate-500 hover:bg-surface active:cursor-grabbing"
              >
                <div
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${node.accentBg} ${node.accentText}`}
                >
                  <NodeIcon type={node.type} className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-slate-100">
                    {node.title}
                  </div>
                  <div className="truncate text-[10px] text-slate-400">
                    {node.shortDesc}
                  </div>
                </div>
                <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-600 group-hover:text-slate-400" />
              </div>
            ))}
          </div>
        </section>

        {/* Security & DevOps Nodes */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-cyan-400/90">
              Security &amp; DevOps
            </h2>
            <span className="text-[10px] text-slate-500">Drag or click</span>
          </div>

          <div className="space-y-1.5">
            {NODE_PALETTE.filter((n) => n.category === 'security').map((node) => (
              <div
                key={node.type}
                draggable
                onDragStart={(e) => handleDragStart(e, node.type)}
                onClick={() => onQuickAddNode(node.type)}
                title="Drag onto canvas or click to add"
                className="group flex cursor-grab items-center gap-2.5 rounded-lg border border-border bg-surface/70 px-2.5 py-2 transition hover:border-slate-500 hover:bg-surface active:cursor-grabbing"
              >
                <div
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${node.accentBg} ${node.accentText}`}
                >
                  <NodeIcon type={node.type} className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-slate-100">
                    {node.title}
                  </div>
                  <div className="truncate text-[10px] text-slate-400">
                    {node.shortDesc}
                  </div>
                </div>
                <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-600 group-hover:text-slate-400" />
              </div>
            ))}
          </div>
        </section>

        {/* RAG & Knowledge Nodes */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-purple-400/90">
              RAG &amp; Knowledge
            </h2>
            <span className="text-[10px] text-slate-500">Drag or click</span>
          </div>

          <div className="space-y-1.5">
            {NODE_PALETTE.filter((n) => n.category === 'rag').map((node) => (
              <div
                key={node.type}
                draggable
                onDragStart={(e) => handleDragStart(e, node.type)}
                onClick={() => onQuickAddNode(node.type)}
                title="Drag onto canvas or click to add"
                className="group flex cursor-grab items-center gap-2.5 rounded-lg border border-border bg-surface/70 px-2.5 py-2 transition hover:border-slate-500 hover:bg-surface active:cursor-grabbing"
              >
                <div
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${node.accentBg} ${node.accentText}`}
                >
                  <NodeIcon type={node.type} className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-slate-100">
                    {node.title}
                  </div>
                  <div className="truncate text-[10px] text-slate-400">
                    {node.shortDesc}
                  </div>
                </div>
                <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-600 group-hover:text-slate-400" />
              </div>
            ))}
          </div>
        </section>

        {/* Starter Templates */}
        <section>
          <div className="mb-2 flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Starter Templates
            </h2>
          </div>

          <div className="space-y-1.5">
            {templates.map((template) => (
              <button
                key={template.key}
                type="button"
                onClick={() => onLoadTemplate(template)}
                className="w-full rounded-lg border border-indigo-500/25 bg-indigo-500/5 px-2.5 py-2 text-left transition hover:border-indigo-400/60 hover:bg-indigo-500/15"
              >
                <div className="truncate text-xs font-medium text-indigo-200">
                  {template.name}
                </div>
                <div className="mt-0.5 line-clamp-2 text-[10px] leading-relaxed text-slate-400">
                  {template.description}
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Saved Workflows */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <FolderOpen className="h-3.5 w-3.5 text-slate-400" />
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Saved Workflows
              </h2>
            </div>
            <span className="rounded bg-surface px-1.5 py-0.5 text-[10px] text-slate-400">
              {workflows.length}
            </span>
          </div>

          {workflows.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-3 text-center text-[11px] text-slate-500">
              No saved workflows yet.
            </p>
          ) : (
            <div className="space-y-1">
              {workflows.map((wf) => {
                const isActive = wf.id === activeWorkflowId;
                return (
                  <div
                    key={wf.id}
                    className={`group flex items-center justify-between rounded-lg border px-2.5 py-2 transition ${
                      isActive
                        ? 'border-indigo-500/60 bg-indigo-500/15'
                        : 'border-transparent bg-surface/40 hover:border-border hover:bg-surface'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectWorkflow(wf)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div
                        className={`truncate text-xs font-medium ${
                          isActive ? 'text-white' : 'text-slate-200'
                        }`}
                      >
                        {wf.name}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {wf.graph_json.nodes?.length ?? 0} nodes
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteWorkflow(wf.id);
                      }}
                      title="Delete workflow"
                      className="ml-1 rounded p-1 text-slate-500 opacity-0 transition hover:bg-rose-500/15 hover:text-rose-400 group-hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
