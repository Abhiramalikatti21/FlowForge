import type {
  ConditionNodeData,
  DnsLookupNodeData,
  ExtractorNodeData,
  HttpFetchNodeData,
  InputNodeData,
  LlmGenerateNodeData,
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

export interface NodePaletteMeta {
  type: NodeType;
  category: 'core' | 'security' | 'rag';
  title: string;
  shortDesc: string;
  accentBorder: string;
  accentBg: string;
  accentText: string;
}

export const NODE_PALETTE: NodePaletteMeta[] = [
  {
    type: 'input',
    category: 'core',
    title: 'Input',
    shortDesc: 'Static text, JSON, or URL',
    accentBorder: 'border-sky-500/40',
    accentBg: 'bg-sky-500/15',
    accentText: 'text-sky-400',
  },
  {
    type: 'http_fetch',
    category: 'core',
    title: 'HTTP Fetch',
    shortDesc: 'GET / POST external API or page',
    accentBorder: 'border-amber-500/40',
    accentBg: 'bg-amber-500/15',
    accentText: 'text-amber-400',
  },
  {
    type: 'llm_generate',
    category: 'core',
    title: 'LLM Generate',
    shortDesc: 'Prompt Gemini with variables',
    accentBorder: 'border-indigo-500/40',
    accentBg: 'bg-indigo-500/15',
    accentText: 'text-indigo-400',
  },
  {
    type: 'extractor',
    category: 'core',
    title: 'Structured Extractor',
    shortDesc: 'Extract JSON or bullet points',
    accentBorder: 'border-violet-500/40',
    accentBg: 'bg-violet-500/15',
    accentText: 'text-violet-400',
  },
  {
    type: 'condition',
    category: 'core',
    title: 'Condition Router',
    shortDesc: 'Route true / false branches',
    accentBorder: 'border-teal-500/40',
    accentBg: 'bg-teal-500/15',
    accentText: 'text-teal-400',
  },
  {
    type: 'output',
    category: 'core',
    title: 'Output Inspector',
    shortDesc: 'Collect & display final result',
    accentBorder: 'border-emerald-500/40',
    accentBg: 'bg-emerald-500/15',
    accentText: 'text-emerald-400',
  },
  {
    type: 'ssl_check',
    category: 'security',
    title: 'SSL Certificate Check',
    shortDesc: 'Inspect TLS cert & expiry days',
    accentBorder: 'border-cyan-500/40',
    accentBg: 'bg-cyan-500/15',
    accentText: 'text-cyan-400',
  },
  {
    type: 'security_headers',
    category: 'security',
    title: 'Security Headers Audit',
    shortDesc: 'Grade HSTS, CSP, XFO & headers',
    accentBorder: 'border-orange-500/40',
    accentBg: 'bg-orange-500/15',
    accentText: 'text-orange-400',
  },
  {
    type: 'dns_lookup',
    category: 'security',
    title: 'DNS & Email Auth',
    shortDesc: 'Resolve A, MX, NS, SPF & DMARC',
    accentBorder: 'border-lime-500/40',
    accentBg: 'bg-lime-500/15',
    accentText: 'text-lime-400',
  },
  {
    type: 'secret_scan',
    category: 'security',
    title: 'Secret Scanner',
    shortDesc: 'Detect leaked keys, tokens & JWTs',
    accentBorder: 'border-rose-500/40',
    accentBg: 'bg-rose-500/15',
    accentText: 'text-rose-400',
  },
  {
    type: 'webhook_notify',
    category: 'security',
    title: 'Webhook Notifier',
    shortDesc: 'Alert Slack, Discord or webhook',
    accentBorder: 'border-fuchsia-500/40',
    accentBg: 'bg-fuchsia-500/15',
    accentText: 'text-fuchsia-400',
  },
  {
    type: 'rag_ingest',
    category: 'rag',
    title: 'RAG Ingest',
    shortDesc: 'Chunk, embed & store in Postgres',
    accentBorder: 'border-purple-500/40',
    accentBg: 'bg-purple-500/15',
    accentText: 'text-purple-400',
  },
  {
    type: 'rag_retrieve',
    category: 'rag',
    title: 'RAG Retrieve',
    shortDesc: 'Semantic search with citations',
    accentBorder: 'border-blue-500/40',
    accentBg: 'bg-blue-500/15',
    accentText: 'text-blue-400',
  },
];

export const NODE_META_MAP: Record<NodeType, NodePaletteMeta> = Object.fromEntries(
  NODE_PALETTE.map((item) => [item.type, item])
) as Record<NodeType, NodePaletteMeta>;

export function createDefaultNodeData(type: NodeType): WorkflowNodeData {
  switch (type) {
    case 'input':
      return {
        label: 'Input',
        value: '',
        inputFormat: 'text',
      } satisfies InputNodeData;
    case 'http_fetch':
      return {
        label: 'HTTP Fetch',
        url: '{{input}}',
        method: 'GET',
      } satisfies HttpFetchNodeData;
    case 'llm_generate':
      return {
        label: 'LLM Generate',
        promptTemplate: 'Process the following input:\n\n{{input}}',
        systemInstruction: 'You are a helpful AI assistant.',
        temperature: 0.4,
      } satisfies LlmGenerateNodeData;
    case 'extractor':
      return {
        label: 'Structured Extractor',
        mode: 'json',
        fields: 'summary, key_entities, sentiment',
        instructions: '',
      } satisfies ExtractorNodeData;
    case 'condition':
      return {
        label: 'Condition Router',
        operator: 'contains',
        value: 'bug',
        caseSensitive: false,
      } satisfies ConditionNodeData;
    case 'output':
      return {
        label: 'Output Inspector',
        format: 'markdown',
      } satisfies OutputNodeData;
    case 'ssl_check':
      return {
        label: 'SSL Certificate Check',
        host: '{{input}}',
        port: 443,
      } satisfies SslCheckNodeData;
    case 'security_headers':
      return {
        label: 'Security Headers Audit',
        url: 'https://{{input}}',
      } satisfies SecurityHeadersNodeData;
    case 'dns_lookup':
      return {
        label: 'DNS & Email Auth',
        domain: '{{input}}',
        checkEmailAuth: true,
      } satisfies DnsLookupNodeData;
    case 'secret_scan':
      return {
        label: 'Secret Scanner',
        targetText: '',
        failOnFindings: false,
      } satisfies SecretScanNodeData;
    case 'webhook_notify':
      return {
        label: 'Webhook Notifier',
        webhookUrl: '',
        messageTemplate: '{{input}}',
        format: 'generic',
      } satisfies WebhookNotifyNodeData;
    case 'rag_ingest':
      return {
        label: 'RAG Ingest',
        collection: 'security-runbooks',
        source: 'manual-doc',
        chunkSize: 500,
        chunkOverlap: 100,
        replaceCollection: false,
      } satisfies RagIngestNodeData;
    case 'rag_retrieve':
      return {
        label: 'RAG Retrieve',
        collection: 'security-runbooks',
        query: '',
        topK: 4,
        minScore: 0.45,
      } satisfies RagRetrieveNodeData;
  }
}

export function buildUniqueNodeId(
  type: NodeType,
  existingIds: string[]
): string {
  const existing = new Set(existingIds);
  let idx = 1;
  while (existing.has(`${type}_${idx}`)) {
    idx += 1;
  }
  return `${type}_${idx}`;
}
