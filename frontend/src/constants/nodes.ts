import type {
  ConditionNodeData,
  ExtractorNodeData,
  HttpFetchNodeData,
  InputNodeData,
  LlmGenerateNodeData,
  NodeType,
  OutputNodeData,
  WorkflowNodeData,
} from '@flowforge/shared';

export interface NodePaletteMeta {
  type: NodeType;
  title: string;
  shortDesc: string;
  accentBorder: string;
  accentBg: string;
  accentText: string;
}

export const NODE_PALETTE: NodePaletteMeta[] = [
  {
    type: 'input',
    title: 'Input',
    shortDesc: 'Static text, JSON, or URL',
    accentBorder: 'border-sky-500/40',
    accentBg: 'bg-sky-500/15',
    accentText: 'text-sky-400',
  },
  {
    type: 'http_fetch',
    title: 'HTTP Fetch',
    shortDesc: 'GET / POST external API or page',
    accentBorder: 'border-amber-500/40',
    accentBg: 'bg-amber-500/15',
    accentText: 'text-amber-400',
  },
  {
    type: 'llm_generate',
    title: 'LLM Generate',
    shortDesc: 'Prompt Gemini with variables',
    accentBorder: 'border-indigo-500/40',
    accentBg: 'bg-indigo-500/15',
    accentText: 'text-indigo-400',
  },
  {
    type: 'extractor',
    title: 'Structured Extractor',
    shortDesc: 'Extract JSON or bullet points',
    accentBorder: 'border-violet-500/40',
    accentBg: 'bg-violet-500/15',
    accentText: 'text-violet-400',
  },
  {
    type: 'condition',
    title: 'Condition Router',
    shortDesc: 'Route true / false branches',
    accentBorder: 'border-teal-500/40',
    accentBg: 'bg-teal-500/15',
    accentText: 'text-teal-400',
  },
  {
    type: 'output',
    title: 'Output Inspector',
    shortDesc: 'Collect & display final result',
    accentBorder: 'border-emerald-500/40',
    accentBg: 'bg-emerald-500/15',
    accentText: 'text-emerald-400',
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
