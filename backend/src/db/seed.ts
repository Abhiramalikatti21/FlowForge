import type { WorkflowGraph } from '@flowforge/shared';
import { pool } from './pool.js';
import { createWorkflow } from './workflowsRepo.js';

export interface StarterWorkflowTemplate {
  key: string;
  name: string;
  description: string;
  graph_json: WorkflowGraph;
}

export const STARTER_TEMPLATES: StarterWorkflowTemplate[] = [
  {
    key: 'article-to-linkedin',
    name: 'Web Article to LinkedIn Post',
    description:
      'Fetches a web article or JSON summary, distills key takeaways via Gemini, and drafts an engaging LinkedIn post.',
    graph_json: {
      nodes: [
        {
          id: 'input_url',
          type: 'input',
          position: { x: 60, y: 180 },
          data: {
            label: 'Article URL',
            value:
              'https://en.wikipedia.org/api/rest_v1/page/summary/Artificial_intelligence',
            inputFormat: 'url',
          },
        },
        {
          id: 'fetch_article',
          type: 'http_fetch',
          position: { x: 340, y: 180 },
          data: {
            label: 'HTTP Fetch',
            url: '{{input}}',
            method: 'GET',
          },
        },
        {
          id: 'llm_summarize',
          type: 'llm_generate',
          position: { x: 620, y: 180 },
          data: {
            label: 'Summarize Article',
            promptTemplate:
              'Summarize the key points from this fetched content into 4 clear, insightful bullets:\n\n{{input}}',
            systemInstruction:
              'You are a concise technical editor extracting high-signal insights.',
            temperature: 0.3,
          },
        },
        {
          id: 'llm_linkedin',
          type: 'llm_generate',
          position: { x: 900, y: 180 },
          data: {
            label: 'LinkedIn Post Writer',
            promptTemplate:
              'Turn these takeaways into a punchy LinkedIn post with a strong opening hook, short readable lines, and 3 hashtags:\n\n{{input}}',
            systemInstruction:
              'You are a developer advocate writing authentic, engaging LinkedIn posts.',
            temperature: 0.7,
          },
        },
        {
          id: 'output_post',
          type: 'output',
          position: { x: 1180, y: 180 },
          data: {
            label: 'Final LinkedIn Post',
            format: 'markdown',
          },
        },
      ],
      edges: [
        { id: 'e-url-fetch', source: 'input_url', target: 'fetch_article' },
        {
          id: 'e-fetch-sum',
          source: 'fetch_article',
          target: 'llm_summarize',
        },
        {
          id: 'e-sum-post',
          source: 'llm_summarize',
          target: 'llm_linkedin',
        },
        {
          id: 'e-post-out',
          source: 'llm_linkedin',
          target: 'output_post',
        },
      ],
    },
  },
  {
    key: 'customer-feedback-router',
    name: 'Customer Feedback Router',
    description:
      'Routes incoming feedback: bug/error reports generate an engineering triage ticket; positive feedback generates a warm reply.',
    graph_json: {
      nodes: [
        {
          id: 'fb_input',
          type: 'input',
          position: { x: 60, y: 200 },
          data: {
            label: 'Customer Feedback',
            value:
              'Hi team, I hit a bug when exporting my workflow — the save action threw an error 500.',
            inputFormat: 'text',
          },
        },
        {
          id: 'cond_bug',
          type: 'condition',
          position: { x: 350, y: 200 },
          data: {
            label: 'Contains Bug or Error?',
            operator: 'regex',
            value: '(bug|error)',
            caseSensitive: false,
          },
        },
        {
          id: 'llm_triage',
          type: 'llm_generate',
          position: { x: 660, y: 70 },
          data: {
            label: 'Bug Triage Ticket',
            promptTemplate:
              'Convert this customer report into a structured engineering bug triage ticket (Summary, Severity, Suspected Area, Next Action):\n\n{{input}}',
            systemInstruction:
              'You are a senior support engineer creating crisp triage tickets.',
            temperature: 0.2,
          },
        },
        {
          id: 'out_triage',
          type: 'output',
          position: { x: 960, y: 70 },
          data: {
            label: 'Triage Ticket Output',
            format: 'markdown',
          },
        },
        {
          id: 'llm_thanks',
          type: 'llm_generate',
          position: { x: 660, y: 330 },
          data: {
            label: 'Thank You Reply',
            promptTemplate:
              'Write a warm, appreciative reply to this customer feedback:\n\n{{input}}',
            systemInstruction:
              'You are a friendly customer success manager.',
            temperature: 0.6,
          },
        },
        {
          id: 'out_thanks',
          type: 'output',
          position: { x: 960, y: 330 },
          data: {
            label: 'Thank You Output',
            format: 'text',
          },
        },
      ],
      edges: [
        { id: 'e-fb-cond', source: 'fb_input', target: 'cond_bug' },
        {
          id: 'e-cond-true',
          source: 'cond_bug',
          sourceHandle: 'true',
          target: 'llm_triage',
        },
        { id: 'e-triage-out', source: 'llm_triage', target: 'out_triage' },
        {
          id: 'e-cond-false',
          source: 'cond_bug',
          sourceHandle: 'false',
          target: 'llm_thanks',
        },
        { id: 'e-thanks-out', source: 'llm_thanks', target: 'out_thanks' },
      ],
    },
  },
];

export async function seedStarterWorkflows(): Promise<void> {
  const countResult = await pool.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM workflows'
  );
  const existingCount = Number(countResult.rows[0]?.count ?? '0');

  if (existingCount > 0) {
    return;
  }

  for (const template of STARTER_TEMPLATES) {
    await createWorkflow({
      name: template.name,
      description: template.description,
      graph_json: template.graph_json,
    });
  }

  console.log(`Seeded ${STARTER_TEMPLATES.length} starter workflows.`);
}
