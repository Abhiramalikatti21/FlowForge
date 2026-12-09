import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import type {
  ConditionNodeData,
  DnsLookupNodeData,
  ExtractorNodeData,
  HttpFetchNodeData,
  InputNodeData,
  LlmGenerateNodeData,
  NodeExecutionStatus,
  NodeType,
  OutputNodeData,
  RagIngestNodeData,
  RagRetrieveNodeData,
  SecretScanNodeData,
  SecurityHeadersNodeData,
  SslCheckNodeData,
  WebhookNotifyNodeData,
  WorkflowNodeData,
} from '@flowforge/shared';
import { NODE_META_MAP } from '../constants/nodes';
import { useNodeRuntimeState } from '../context/ExecutionContext';
import { NodeIcon } from './NodeIcon';

export type FlowNode = Node<WorkflowNodeData, NodeType>;

function getNodePreview(type: NodeType, data: WorkflowNodeData, liveOutput?: string): string {
  switch (type) {
    case 'input': {
      const d = data as InputNodeData;
      return d.value?.trim() || 'Empty input';
    }
    case 'http_fetch': {
      const d = data as HttpFetchNodeData;
      return `${d.method || 'GET'} ${d.url || '(no url)'}`;
    }
    case 'llm_generate': {
      const d = data as LlmGenerateNodeData;
      return d.promptTemplate?.trim() || 'No prompt configured';
    }
    case 'extractor': {
      const d = data as ExtractorNodeData;
      return `${(d.mode || 'json').toUpperCase()} · ${d.fields || 'fields'}`;
    }
    case 'condition': {
      const d = data as ConditionNodeData;
      return `${d.operator} "${d.value ?? ''}"`;
    }
    case 'output': {
      if (liveOutput) {
        return liveOutput;
      }
      const d = data as OutputNodeData;
      return `Format: ${d.format || 'markdown'}`;
    }
    case 'ssl_check': {
      const d = data as SslCheckNodeData;
      return `TLS ${d.host || '{{input}}'}:${d.port ?? 443}`;
    }
    case 'security_headers': {
      const d = data as SecurityHeadersNodeData;
      return `Audit ${d.url || '{{input}}'}`;
    }
    case 'dns_lookup': {
      const d = data as DnsLookupNodeData;
      return `DNS ${d.domain || '{{input}}'}`;
    }
    case 'secret_scan': {
      const d = data as SecretScanNodeData;
      return d.targetText?.trim()
        ? 'Scanning configured text'
        : 'Scanning {{input}} for secrets';
    }
    case 'webhook_notify': {
      const d = data as WebhookNotifyNodeData;
      return `${(d.format || 'generic').toUpperCase()} → ${d.webhookUrl || '(no url)'}`;
    }
    case 'rag_ingest': {
      const d = data as RagIngestNodeData;
      return `Ingest → "${d.collection || 'default'}"`;
    }
    case 'rag_retrieve': {
      const d = data as RagRetrieveNodeData;
      return `Top ${d.topK ?? 4} from "${d.collection || 'default'}" (≥${d.minScore ?? 0.45})`;
    }
  }
}

function getStatusStyles(status: NodeExecutionStatus, selected: boolean): string {
  switch (status) {
    case 'running':
      return 'border-blue-500 ring-2 ring-blue-500/30 shadow-blue-500/10';
    case 'success':
      return selected
        ? 'border-emerald-400 ring-2 ring-emerald-400/25'
        : 'border-emerald-500/75';
    case 'error':
      return 'border-rose-500 ring-2 ring-rose-500/25';
    case 'skipped':
      return 'border-slate-700/70 opacity-50';
    case 'idle':
    default:
      return selected
        ? 'border-indigo-400 ring-2 ring-indigo-500/25'
        : 'border-border hover:border-slate-500';
  }
}

function StatusBadge({
  status,
  durationMs,
}: {
  status: NodeExecutionStatus;
  durationMs?: number;
}) {
  switch (status) {
    case 'running':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/20 px-2 py-0.5 text-[10px] font-medium text-blue-300">
          <span className="h-1.5 w-1.5 animate-ping rounded-full bg-blue-400" />
          running
        </span>
      );
    case 'success':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          {durationMs !== undefined ? `${durationMs}ms` : 'done'}
        </span>
      );
    case 'error':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-medium text-rose-300">
          <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
          error
        </span>
      );
    case 'skipped':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-700/60 px-2 py-0.5 text-[10px] font-medium text-slate-400">
          <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />
          skipped
        </span>
      );
    case 'idle':
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[10px] font-medium text-slate-400">
          <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />
          idle
        </span>
      );
  }
}

export function CustomNode({ id, type, data, selected }: NodeProps<FlowNode>) {
  const nodeType = type as NodeType;
  const meta = NODE_META_MAP[nodeType];
  const runtime = useNodeRuntimeState(id);
  const preview = getNodePreview(nodeType, data, runtime.output);

  return (
    <div
      className={`relative w-64 rounded-xl border bg-panel/95 shadow-xl backdrop-blur transition-all ${getStatusStyles(
        runtime.status,
        Boolean(selected)
      )}`}
    >
      {nodeType !== 'input' && (
        <Handle
          type="target"
          position={Position.Left}
          className="!h-3 !w-3 !border-2 !border-panel !bg-slate-400 transition hover:!bg-indigo-400"
        />
      )}

      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-border/80 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <div
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${meta.accentBg} ${meta.accentText}`}
          >
            <NodeIcon type={nodeType} className="h-3.5 w-3.5" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-slate-100">
              {data.label || meta.title}
            </div>
            <div className="truncate font-mono text-[10px] text-slate-500">
              {id}
            </div>
          </div>
        </div>

        <StatusBadge status={runtime.status} durationMs={runtime.durationMs} />
      </div>

      {/* Body */}
      <div className="px-3 py-2.5">
        <p className="line-clamp-2 text-[11px] leading-relaxed text-slate-400">
          {preview}
        </p>

        {(runtime.cached ||
          runtime.tokenUsage ||
          (runtime.attempts && runtime.attempts > 1)) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {runtime.cached && (
              <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[9px] text-cyan-300">
                Cached
              </span>
            )}
            {runtime.tokenUsage && (
              <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[9px] text-indigo-300">
                {runtime.tokenUsage.totalTokens} tok
              </span>
            )}
            {runtime.attempts && runtime.attempts > 1 && (
              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] text-amber-300">
                {runtime.attempts} attempts
              </span>
            )}
          </div>
        )}

        {runtime.error && (
          <p className="mt-1.5 line-clamp-2 rounded bg-rose-500/10 px-2 py-1 text-[10px] text-rose-300">
            {runtime.error}
          </p>
        )}
      </div>

      {/* Output handles */}
      {nodeType !== 'output' && nodeType !== 'condition' && (
        <Handle
          type="source"
          position={Position.Right}
          className="!h-3 !w-3 !border-2 !border-panel !bg-indigo-400 transition hover:!bg-indigo-300"
        />
      )}

      {nodeType === 'condition' && (
        <>
          <div className="flex items-center justify-end gap-1.5 border-t border-border/60 px-3 py-1 text-[10px] font-medium text-emerald-400">
            <span>true</span>
          </div>
          <Handle
            id="true"
            type="source"
            position={Position.Right}
            style={{ top: '76%' }}
            className="!h-3 !w-3 !border-2 !border-panel !bg-emerald-400"
          />

          <div className="flex items-center justify-end gap-1.5 border-t border-border/60 px-3 py-1 text-[10px] font-medium text-rose-400">
            <span>false</span>
          </div>
          <Handle
            id="false"
            type="source"
            position={Position.Right}
            style={{ top: '92%' }}
            className="!h-3 !w-3 !border-2 !border-panel !bg-rose-400"
          />
        </>
      )}
    </div>
  );
}
