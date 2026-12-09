import type {
  RagIngestNodeData,
  RagRetrieveNodeData,
} from '@flowforge/shared';
import { knowledgeRepo, type KnowledgeStore } from '../db/knowledgeRepo.js';
import type { LLMProvider } from '../llm/provider.js';
import { chunkText, cosineSimilarity } from '../rag/chunker.js';
import type { NodeExecutorMap } from './executor.js';

export function createRagNodeExecutors(
  llmProvider: LLMProvider,
  store: KnowledgeStore = knowledgeRepo
): NodeExecutorMap {
  return {
    rag_ingest: async ({ resolvedData, directInput }) => {
      const data = resolvedData as RagIngestNodeData;
      const text = directInput.trim();
      if (!text) {
        throw new Error(
          'RAG Ingest node received empty input. Connect an Input or HTTP Fetch node upstream.'
        );
      }

      const collection = (data.collection ?? '').trim() || 'default';
      const source = (data.source ?? '').trim() || 'workflow-input';
      const chunkSize =
        typeof data.chunkSize === 'number' && data.chunkSize >= 100
          ? data.chunkSize
          : 600;
      const chunkOverlap =
        typeof data.chunkOverlap === 'number' && data.chunkOverlap >= 0
          ? data.chunkOverlap
          : 120;

      const chunks = chunkText(text, chunkSize, chunkOverlap);
      if (chunks.length === 0) {
        throw new Error('RAG Ingest produced 0 non-empty text chunks.');
      }

      const embeddings = await llmProvider.embed(chunks);
      const inserted = await store.insertChunks({
        collection,
        source,
        chunks: chunks.map((content, idx) => ({
          content,
          embedding: embeddings[idx] ?? [],
        })),
        replaceCollection: data.replaceCollection ?? false,
      });

      return {
        output: JSON.stringify(
          {
            collection,
            source,
            chunksStored: inserted,
            replaceCollection: data.replaceCollection ?? false,
            totalCharacters: text.length,
          },
          null,
          2
        ),
      };
    },

    rag_retrieve: async ({ resolvedData, directInput }) => {
      const data = resolvedData as RagRetrieveNodeData;
      const query = (data.query ?? '').trim() || directInput.trim();
      if (!query) {
        throw new Error(
          'RAG Retrieve node requires a query string or upstream input.'
        );
      }

      const collection = (data.collection ?? '').trim() || 'default';
      const topK =
        typeof data.topK === 'number' && data.topK > 0
          ? Math.min(20, Math.floor(data.topK))
          : 4;
      const minScore =
        typeof data.minScore === 'number' && Number.isFinite(data.minScore)
          ? data.minScore
          : 0.45;

      const storedChunks = await store.getChunksByCollection(collection);
      if (storedChunks.length === 0) {
        return {
          output: `NO_RELEVANT_CONTEXT: Knowledge collection "${collection}" is empty. Run a RAG Ingest workflow first.`,
        };
      }

      const [queryVector] = await llmProvider.embed([query]);
      const scored = storedChunks
        .map((chunk) => ({
          chunk,
          score: cosineSimilarity(queryVector ?? [], chunk.embedding),
        }))
        .filter((entry) => entry.score >= minScore)
        .sort((a, b) => b.score - a.score)
        .slice(0, topK);

      if (scored.length === 0) {
        return {
          output: `NO_RELEVANT_CONTEXT: No chunks in "${collection}" met minimum similarity score ${minScore}.`,
        };
      }

      const formatted = scored
        .map(
          (entry, idx) =>
            `[${idx + 1}] (score: ${entry.score.toFixed(3)}, source: ${entry.chunk.source}#${entry.chunk.chunk_index})\n${entry.chunk.content}`
        )
        .join('\n\n');

      return {
        output: `Retrieved ${scored.length} grounded chunk(s) from "${collection}" for query "${query}":\n\n${formatted}`,
      };
    },
  };
}
