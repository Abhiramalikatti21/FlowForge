import { describe, expect, it } from 'vitest';
import type { WorkflowGraph } from '@flowforge/shared';
import type { KnowledgeChunkRecord, KnowledgeStore } from '../../db/knowledgeRepo.js';
import type { LLMProvider } from '../../llm/provider.js';
import { chunkText, cosineSimilarity } from '../../rag/chunker.js';
import { executeWorkflowGraph } from '../executor.js';
import { createRagNodeExecutors } from '../ragNodes.js';

function createInMemoryStore(): KnowledgeStore {
  const rows: KnowledgeChunkRecord[] = [];
  return {
    async insertChunks({ collection, source, chunks, replaceCollection }) {
      if (replaceCollection) {
        for (let i = rows.length - 1; i >= 0; i--) {
          if (rows[i].collection === collection) {
            rows.splice(i, 1);
          }
        }
      }
      chunks.forEach((chunk, idx) => {
        rows.push({
          id: `chunk-${rows.length + 1}`,
          collection,
          source,
          chunk_index: idx,
          content: chunk.content,
          embedding: chunk.embedding,
          created_at: new Date().toISOString(),
        });
      });
      return chunks.length;
    },
    async getChunksByCollection(collection) {
      return rows.filter((r) => r.collection === collection);
    },
  };
}

// Deterministic toy embedding by topic keywords for unit testing similarity
function createTopicEmbedProvider(): LLMProvider {
  return {
    name: 'mock-embed',
    async generate({ prompt }) {
      return `Grounded answer for: ${prompt.slice(0, 40)}`;
    },
    async embed(texts) {
      return texts.map((text) => {
        const lower = text.toLowerCase();
        return [
          lower.includes('ssl') || lower.includes('certificate') ? 1 : 0,
          lower.includes('hsts') || lower.includes('header') ? 1 : 0,
          lower.includes('cooking') || lower.includes('recipe') ? 1 : 0,
        ];
      });
    },
  };
}

describe('RAG Chunker, Similarity & Nodes', () => {
  it('chunks long text with overlap and computes cosine similarity', () => {
    const text = Array.from({ length: 12 }, (_, i) => `Sentence number ${i + 1}.`).join(' ');
    const chunks = chunkText(text, 120, 30);
    expect(chunks.length).toBeGreaterThan(1);
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0, 0], [0, 1, 0])).toBeCloseTo(0);
  });

  it('ingests chunks and retrieves grounded context while blocking off-topic queries', async () => {
    const store = createInMemoryStore();
    const llm = createTopicEmbedProvider();
    const executors = createRagNodeExecutors(llm, store);

    const ingestGraph: WorkflowGraph = {
      nodes: [
        {
          id: 'doc',
          type: 'input',
          position: { x: 0, y: 0 },
          data: {
            label: 'Runbook',
            value: 'SSL certificates below 14 days must trigger #secops-alerts.',
          },
        },
        {
          id: 'ingest',
          type: 'rag_ingest',
          position: { x: 200, y: 0 },
          data: {
            label: 'Ingest',
            collection: 'runbooks',
            source: 'ssl.md',
            replaceCollection: true,
          },
        },
      ],
      edges: [{ id: 'e1', source: 'doc', target: 'ingest' }],
    };

    const ingestRes = await executeWorkflowGraph({
      runId: 'run-rag-ingest',
      graph: ingestGraph,
      executors,
    });
    expect(ingestRes.status).toBe('completed');
    expect(JSON.parse(ingestRes.outputs['ingest']).chunksStored).toBe(1);

    // On-topic retrieval passes minScore and includes [1] citation
    const hitGraph: WorkflowGraph = {
      nodes: [
        {
          id: 'q',
          type: 'input',
          position: { x: 0, y: 0 },
          data: { label: 'Question', value: 'What is the SSL threshold?' },
        },
        {
          id: 'ret',
          type: 'rag_retrieve',
          position: { x: 200, y: 0 },
          data: {
            label: 'Retrieve',
            collection: 'runbooks',
            topK: 3,
            minScore: 0.7,
          },
        },
      ],
      edges: [{ id: 'e1', source: 'q', target: 'ret' }],
    };

    const hitRes = await executeWorkflowGraph({
      runId: 'run-rag-hit',
      graph: hitGraph,
      executors,
    });
    expect(hitRes.outputs['ret']).toContain('[1]');
    expect(hitRes.outputs['ret']).toContain('ssl.md#0');

    // Off-topic query falls below minScore and returns NO_RELEVANT_CONTEXT (anti-hallucination gate)
    const missGraph: WorkflowGraph = {
      nodes: [
        {
          id: 'q',
          type: 'input',
          position: { x: 0, y: 0 },
          data: { label: 'Question', value: 'Give me a pasta cooking recipe' },
        },
        {
          id: 'ret',
          type: 'rag_retrieve',
          position: { x: 200, y: 0 },
          data: {
            label: 'Retrieve',
            collection: 'runbooks',
            topK: 3,
            minScore: 0.7,
          },
        },
      ],
      edges: [{ id: 'e1', source: 'q', target: 'ret' }],
    };

    const missRes = await executeWorkflowGraph({
      runId: 'run-rag-miss',
      graph: missGraph,
      executors,
    });
    expect(missRes.outputs['ret']).toContain('NO_RELEVANT_CONTEXT');
    expect(missRes.outputs['ret']).not.toContain('[1]');
  });
});
