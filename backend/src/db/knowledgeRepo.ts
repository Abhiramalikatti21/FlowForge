import { pool } from './pool.js';

export interface KnowledgeChunkRecord {
  id: string;
  collection: string;
  source: string;
  chunk_index: number;
  content: string;
  embedding: number[];
  created_at: string;
}

export interface KnowledgeCollectionSummary {
  collection: string;
  chunkCount: number;
  updatedAt: string;
}

export interface KnowledgeStore {
  insertChunks(params: {
    collection: string;
    source: string;
    chunks: Array<{ content: string; embedding: number[] }>;
    replaceCollection?: boolean;
  }): Promise<number>;
  getChunksByCollection(collection: string): Promise<KnowledgeChunkRecord[]>;
}

export const knowledgeRepo: KnowledgeStore & {
  listCollections(): Promise<KnowledgeCollectionSummary[]>;
  deleteCollection(collection: string): Promise<number>;
} = {
  async insertChunks({ collection, source, chunks, replaceCollection }) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      if (replaceCollection) {
        await client.query(
          'DELETE FROM knowledge_chunks WHERE collection = $1',
          [collection]
        );
      }

      for (let idx = 0; idx < chunks.length; idx++) {
        const chunk = chunks[idx];
        await client.query(
          `INSERT INTO knowledge_chunks (collection, source, chunk_index, content, embedding)
           VALUES ($1, $2, $3, $4, $5::jsonb)`,
          [
            collection,
            source,
            idx,
            chunk.content,
            JSON.stringify(chunk.embedding),
          ]
        );
      }

      await client.query('COMMIT');
      return chunks.length;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async getChunksByCollection(collection: string) {
    const result = await pool.query(
      `SELECT id, collection, source, chunk_index, content, embedding, created_at
       FROM knowledge_chunks
       WHERE collection = $1
       ORDER BY chunk_index ASC`,
      [collection]
    );

    return result.rows.map((row) => ({
      id: String(row.id),
      collection: String(row.collection),
      source: String(row.source),
      chunk_index: Number(row.chunk_index),
      content: String(row.content),
      embedding: row.embedding as number[],
      created_at: new Date(row.created_at as string | Date).toISOString(),
    }));
  },

  async listCollections() {
    const result = await pool.query(
      `SELECT collection,
              COUNT(*)::int AS chunk_count,
              MAX(created_at) AS updated_at
       FROM knowledge_chunks
       GROUP BY collection
       ORDER BY MAX(created_at) DESC`
    );

    return result.rows.map((row) => ({
      collection: String(row.collection),
      chunkCount: Number(row.chunk_count),
      updatedAt: new Date(row.updated_at as string | Date).toISOString(),
    }));
  },

  async deleteCollection(collection: string) {
    const result = await pool.query(
      'DELETE FROM knowledge_chunks WHERE collection = $1',
      [collection]
    );
    return result.rowCount ?? 0;
  },
};
