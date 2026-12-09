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
  {
    key: 'domain-security-auditor',
    name: 'Domain Security Posture Auditor',
    description:
      'Runs SSL Certificate, Security Headers, and DNS/SPF/DMARC checks in parallel, then synthesizes an executive security report.',
    graph_json: {
      nodes: [
        {
          id: 'domain_input',
          type: 'input',
          position: { x: 40, y: 200 },
          data: {
            label: 'Target Domain',
            value: 'github.com',
            inputFormat: 'text',
          },
        },
        {
          id: 'ssl_1',
          type: 'ssl_check',
          position: { x: 340, y: 50 },
          data: {
            label: 'SSL Certificate Check',
            host: '{{input}}',
            port: 443,
          },
        },
        {
          id: 'headers_1',
          type: 'security_headers',
          position: { x: 340, y: 200 },
          data: {
            label: 'Security Headers Audit',
            url: 'https://{{input}}',
          },
        },
        {
          id: 'dns_1',
          type: 'dns_lookup',
          position: { x: 340, y: 350 },
          data: {
            label: 'DNS & Email Auth',
            domain: '{{input}}',
            checkEmailAuth: true,
          },
        },
        {
          id: 'llm_report',
          type: 'llm_generate',
          position: { x: 670, y: 200 },
          data: {
            label: 'Security Posture Report',
            promptTemplate:
              'Analyze these three security checks for {{domain_input.output}} and produce a crisp DevSecOps audit summary with Risk Level, Findings, and Top 3 Action Items:\n\n{{input}}',
            systemInstruction:
              'You are a principal cloud security engineer writing concise, actionable audit reports.',
            temperature: 0.2,
          },
        },
        {
          id: 'out_report',
          type: 'output',
          position: { x: 970, y: 200 },
          data: {
            label: 'Security Audit Output',
            format: 'markdown',
          },
        },
      ],
      edges: [
        { id: 'e-dom-ssl', source: 'domain_input', target: 'ssl_1' },
        { id: 'e-dom-hdr', source: 'domain_input', target: 'headers_1' },
        { id: 'e-dom-dns', source: 'domain_input', target: 'dns_1' },
        { id: 'e-ssl-llm', source: 'ssl_1', target: 'llm_report' },
        { id: 'e-hdr-llm', source: 'headers_1', target: 'llm_report' },
        { id: 'e-dns-llm', source: 'dns_1', target: 'llm_report' },
        { id: 'e-llm-out', source: 'llm_report', target: 'out_report' },
      ],
    },
  },
  {
    key: 'rag-document-ingest',
    name: 'RAG Knowledge Base Ingest',
    description:
      'Chunks and embeds reference documentation or runbooks into PostgreSQL for grounded, low-hallucination Q&A.',
    graph_json: {
      nodes: [
        {
          id: 'doc_input',
          type: 'input',
          position: { x: 60, y: 180 },
          data: {
            label: 'Reference Document',
            value:
              'FlowForge Incident Runbook v2.1: If an SSL certificate has fewer than 14 days remaining, escalate to #secops-alerts immediately and rotate via cert-manager. Production APIs must enforce Strict-Transport-Security with max-age=31536000 and Content-Security-Policy.',
            inputFormat: 'text',
          },
        },
        {
          id: 'rag_ingest_1',
          type: 'rag_ingest',
          position: { x: 380, y: 180 },
          data: {
            label: 'Embed & Store Chunks',
            collection: 'security-runbooks',
            source: 'incident-runbook-v2.1.md',
            chunkSize: 500,
            chunkOverlap: 100,
            replaceCollection: true,
          },
        },
        {
          id: 'ingest_out',
          type: 'output',
          position: { x: 700, y: 180 },
          data: {
            label: 'Ingest Receipt',
            format: 'json',
          },
        },
      ],
      edges: [
        { id: 'e-doc-ing', source: 'doc_input', target: 'rag_ingest_1' },
        { id: 'e-ing-out', source: 'rag_ingest_1', target: 'ingest_out' },
      ],
    },
  },
  {
    key: 'rag-grounded-qa',
    name: 'RAG Grounded Q&A (Anti-Hallucination)',
    description:
      'Retrieves cited chunks from PostgreSQL and blocks the LLM from guessing when similarity is below threshold.',
    graph_json: {
      nodes: [
        {
          id: 'qa_input',
          type: 'input',
          position: { x: 50, y: 200 },
          data: {
            label: 'User Question',
            value: 'What is our SSL certificate escalation threshold?',
            inputFormat: 'text',
          },
        },
        {
          id: 'rag_ret_1',
          type: 'rag_retrieve',
          position: { x: 330, y: 200 },
          data: {
            label: 'Retrieve Grounded Context',
            collection: 'security-runbooks',
            topK: 4,
            minScore: 0.45,
          },
        },
        {
          id: 'cond_grounded',
          type: 'condition',
          position: { x: 610, y: 200 },
          data: {
            label: 'Context Found?',
            operator: 'contains',
            value: '[1]',
            caseSensitive: false,
          },
        },
        {
          id: 'llm_grounded',
          type: 'llm_generate',
          position: { x: 900, y: 70 },
          data: {
            label: 'Grounded Answer',
            promptTemplate:
              'Question: {{qa_input.output}}\n\nRetrieved Context:\n{{input}}\n\nAnswer concisely using ONLY the retrieved context and cite [1], [2], etc.',
            systemInstruction:
              'You are a strict retrieval-grounded assistant. Never invent facts outside the provided context. If the answer is missing from context, say "I do not have enough information in the knowledge base."',
            temperature: 0.1,
          },
        },
        {
          id: 'out_grounded',
          type: 'output',
          position: { x: 1180, y: 70 },
          data: {
            label: 'Cited Answer Output',
            format: 'markdown',
          },
        },
        {
          id: 'out_fallback',
          type: 'output',
          position: { x: 900, y: 330 },
          data: {
            label: 'No Context Guardrail',
            format: 'text',
          },
        },
      ],
      edges: [
        { id: 'e-q-ret', source: 'qa_input', target: 'rag_ret_1' },
        { id: 'e-ret-cond', source: 'rag_ret_1', target: 'cond_grounded' },
        {
          id: 'e-cond-t',
          source: 'cond_grounded',
          sourceHandle: 'true',
          target: 'llm_grounded',
        },
        { id: 'e-llm-out', source: 'llm_grounded', target: 'out_grounded' },
        {
          id: 'e-cond-f',
          source: 'cond_grounded',
          sourceHandle: 'false',
          target: 'out_fallback',
        },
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
