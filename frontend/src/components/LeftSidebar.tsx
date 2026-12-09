import { useMemo, useState, type DragEvent } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FolderOpen,
  GripVertical,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { NodeType, WorkflowRecord } from '@flowforge/shared';
import type { StarterTemplateDto } from '../api/client';
import { NODE_PALETTE, type NodePaletteMeta } from '../constants/nodes';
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

type SectionKey = 'core' | 'security' | 'rag' | 'templates';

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
  const [searchQuery, setSearchQuery] = useState('');
  const [openSections, setOpenSections] = useState<Record<SectionKey, boolean>>({
    core: true,
    security: true,
    rag: true,
    templates: true,
  });

  const handleDragStart = (event: DragEvent<HTMLDivElement>, type: NodeType) => {
    event.dataTransfer.setData('application/flowforge-node', type);
    event.dataTransfer.effectAllowed = 'move';
  };

  const toggleSection = (key: SectionKey) => {
    setOpenSections((curr) => ({ ...curr, [key]: !curr[key] }));
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const isSearching = normalizedQuery.length > 0;

  const filterNode = (node: NodePaletteMeta) => {
    if (!isSearching) return true;
    return (
      node.title.toLowerCase().includes(normalizedQuery) ||
      node.shortDesc.toLowerCase().includes(normalizedQuery) ||
      node.type.toLowerCase().includes(normalizedQuery)
    );
  };

  const coreNodes = useMemo(
    () => NODE_PALETTE.filter((n) => n.category === 'core' && filterNode(n)),
    [normalizedQuery]
  );
  const securityNodes = useMemo(
    () =>
      NODE_PALETTE.filter((n) => n.category === 'security' && filterNode(n)),
    [normalizedQuery]
  );
  const ragNodes = useMemo(
    () => NODE_PALETTE.filter((n) => n.category === 'rag' && filterNode(n)),
    [normalizedQuery]
  );

  const filteredTemplates = useMemo(() => {
    if (!isSearching) return templates;
    return templates.filter(
      (t) =>
        t.name.toLowerCase().includes(normalizedQuery) ||
        t.description.toLowerCase().includes(normalizedQuery)
    );
  }, [templates, normalizedQuery]);

  const filteredWorkflows = useMemo(() => {
    if (!isSearching) return workflows;
    return workflows.filter((wf) =>
      wf.name.toLowerCase().includes(normalizedQuery)
    );
  }, [workflows, normalizedQuery]);

  const renderNodeList = (items: NodePaletteMeta[]) => (
    <div className="space-y-1.5">
      {items.map((node) => (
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
  );

  const renderAccordionSection = (
    key: SectionKey,
    title: string,
    count: number,
    accentClass: string,
    children: React.ReactNode,
    leadingIcon?: React.ReactNode
  ) => {
    if (isSearching && count === 0) {
      return null;
    }
    const isExpanded = isSearching ? true : openSections[key];

    return (
      <section>
        <button
          type="button"
          onClick={() => toggleSection(key)}
          className="mb-2 flex w-full items-center justify-between text-left"
        >
          <div className="flex items-center gap-1.5">
            {isExpanded ? (
              <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
            )}
            {leadingIcon}
            <h2
              className={`text-[11px] font-semibold uppercase tracking-wider ${accentClass}`}
            >
              {title}
            </h2>
          </div>
          <span className="rounded bg-surface px-1.5 py-0.5 text-[10px] text-slate-500">
            {count}
          </span>
        </button>

        {isExpanded && children}
      </section>
    );
  };

  return (
    <aside style={{ width }} className="flex shrink-0 flex-col bg-panel">
      {/* Search Filter */}
      <div className="border-b border-border p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter nodes & templates..."
            aria-label="Filter nodes and templates"
            className="w-full rounded-lg border border-border bg-canvas py-1.5 pl-8 pr-7 text-xs text-slate-100 placeholder-slate-500 outline-none transition focus:border-indigo-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear filter"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-500 hover:text-slate-200"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-3">
        {renderAccordionSection(
          'core',
          'Core & AI',
          coreNodes.length,
          'text-slate-400',
          renderNodeList(coreNodes)
        )}

        {renderAccordionSection(
          'security',
          'Security & DevOps',
          securityNodes.length,
          'text-cyan-400/90',
          renderNodeList(securityNodes)
        )}

        {renderAccordionSection(
          'rag',
          'RAG & Knowledge',
          ragNodes.length,
          'text-purple-400/90',
          renderNodeList(ragNodes)
        )}

        {renderAccordionSection(
          'templates',
          'Starter Templates',
          filteredTemplates.length,
          'text-slate-400',
          <div className="space-y-1.5">
            {filteredTemplates.map((template) => (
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
          </div>,
          <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
        )}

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
              {filteredWorkflows.length}
            </span>
          </div>

          {filteredWorkflows.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-3 text-center text-[11px] text-slate-500">
              {isSearching
                ? 'No matching workflows.'
                : 'No saved workflows yet.'}
            </p>
          ) : (
            <div className="space-y-1">
              {filteredWorkflows.map((wf) => {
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
