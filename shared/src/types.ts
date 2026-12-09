export type NodeType =
  | 'input'
  | 'http_fetch'
  | 'llm_generate'
  | 'extractor'
  | 'condition'
  | 'output'
  | 'ssl_check'
  | 'security_headers'
  | 'dns_lookup'
  | 'secret_scan'
  | 'webhook_notify'
  | 'rag_ingest'
  | 'rag_retrieve';

export type NodeExecutionStatus =
  | 'idle'
  | 'running'
  | 'success'
  | 'error'
  | 'skipped';

export type ConditionOperator =
  | 'contains'
  | 'not_contains'
  | 'equals'
  | 'length_gt'
  | 'regex';

export interface BaseNodeData extends Record<string, unknown> {
  label: string;
}

export interface InputNodeData extends BaseNodeData {
  value: string;
  inputFormat?: 'text' | 'json' | 'url';
}

export interface HttpFetchNodeData extends BaseNodeData {
  url: string;
  method: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
}

export interface LlmGenerateNodeData extends BaseNodeData {
  promptTemplate: string;
  systemInstruction?: string;
  temperature?: number;
  model?: string;
}

export interface ExtractorNodeData extends BaseNodeData {
  mode: 'json' | 'bullets';
  fields: string;
  instructions?: string;
  model?: string;
}

export interface ConditionNodeData extends BaseNodeData {
  operator: ConditionOperator;
  value: string;
  caseSensitive?: boolean;
}

export interface OutputNodeData extends BaseNodeData {
  format?: 'text' | 'json' | 'markdown';
}

export interface SslCheckNodeData extends BaseNodeData {
  host: string;
  port?: number;
  timeoutMs?: number;
}

export interface SecurityHeadersNodeData extends BaseNodeData {
  url: string;
  timeoutMs?: number;
}

export interface DnsLookupNodeData extends BaseNodeData {
  domain: string;
  checkEmailAuth?: boolean;
}

export interface SecretScanNodeData extends BaseNodeData {
  targetText?: string;
  failOnFindings?: boolean;
}

export interface WebhookNotifyNodeData extends BaseNodeData {
  webhookUrl: string;
  messageTemplate: string;
  format?: 'generic' | 'slack' | 'discord';
}

export interface RagIngestNodeData extends BaseNodeData {
  collection: string;
  source?: string;
  chunkSize?: number;
  chunkOverlap?: number;
  replaceCollection?: boolean;
}

export interface RagRetrieveNodeData extends BaseNodeData {
  collection: string;
  query?: string;
  topK?: number;
  minScore?: number;
}

export type WorkflowNodeData =
  | InputNodeData
  | HttpFetchNodeData
  | LlmGenerateNodeData
  | ExtractorNodeData
  | ConditionNodeData
  | OutputNodeData
  | SslCheckNodeData
  | SecurityHeadersNodeData
  | DnsLookupNodeData
  | SecretScanNodeData
  | WebhookNotifyNodeData
  | RagIngestNodeData
  | RagRetrieveNodeData;

export interface WorkflowNode<TData extends WorkflowNodeData = WorkflowNodeData> {
  id: string;
  type: NodeType;
  position: {
    x: number;
    y: number;
  };
  data: TData;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
}

export interface WorkflowGraph {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

export interface WorkflowRecord {
  id: string;
  name: string;
  description: string;
  graph_json: WorkflowGraph;
  created_at: string;
  updated_at: string;
}

export type WorkflowRunStatus = 'running' | 'completed' | 'failed';

export interface NodeRunLog {
  nodeId: string;
  status: Exclude<NodeExecutionStatus, 'idle' | 'running'>;
  output?: string;
  error?: string;
  durationMs?: number;
  timestamp: string;
}

export interface WorkflowRunRecord {
  id: string;
  workflow_id: string;
  status: WorkflowRunStatus;
  node_logs: NodeRunLog[];
  started_at: string;
  completed_at: string | null;
}

export type WsExecutionEvent =
  | {
      type: 'node:start';
      runId: string;
      nodeId: string;
      timestamp: string;
    }
  | {
      type: 'node:success';
      runId: string;
      nodeId: string;
      output: string;
      durationMs: number;
    }
  | {
      type: 'node:skipped';
      runId: string;
      nodeId: string;
    }
  | {
      type: 'node:error';
      runId: string;
      nodeId: string;
      error: string;
      durationMs: number;
    }
  | {
      type: 'run:complete';
      runId: string;
      status: Exclude<WorkflowRunStatus, 'running'>;
      totalDurationMs: number;
      outputs: Record<string, string>;
    };
