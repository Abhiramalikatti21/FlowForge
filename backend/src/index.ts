import Fastify from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import { env } from './config/env.js';
import { pool, waitForDatabase } from './db/pool.js';
import { runMigrations } from './db/migrate.js';
import { seedStarterWorkflows } from './db/seed.js';
import { createNodeExecutors } from './engine/nodes.js';
import { createLLMProvider } from './llm/factory.js';
import { closeRedis, initRedis, pingRedis } from './redis/client.js';
import { registerWorkflowRoutes } from './routes/workflows.js';
import { registerWsRoutes } from './routes/ws.js';
import { metrics } from './services/metrics.js';
import { RunManager } from './services/runManager.js';

export async function buildApp() {
  const app = Fastify({
    logger: true,
  });

  const allowedOrigins = env.corsOrigin
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  await app.register(cors, {
    origin: env.corsOrigin.trim() === '*' ? true : allowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  await app.register(websocket);

  const llmProvider = createLLMProvider(env.llmProvider, { useCache: true });
  const executors = createNodeExecutors(llmProvider);
  const runManager = new RunManager(executors);
  await runManager.initDistributed();

  app.get('/health', async (_request, reply) => {
    try {
      await pool.query('SELECT 1');
      const redisStatus = await pingRedis();
      return {
        status: 'ok',
        database: 'connected',
        redis: redisStatus,
      };
    } catch (error) {
      reply.code(503);
      return {
        status: 'error',
        database: 'disconnected',
        redis: await pingRedis(),
        message: error instanceof Error ? error.message : 'Unknown DB error',
      };
    }
  });

  app.get('/api/metrics', async () => {
    return metrics.getSnapshot();
  });

  app.get('/metrics', async (_request, reply) => {
    reply.type('text/plain; version=0.0.4; charset=utf-8');
    return metrics.toPrometheusText();
  });

  registerWorkflowRoutes(app, runManager);
  registerWsRoutes(app, runManager);

  return { app, runManager };
}

async function start() {
  await waitForDatabase();
  await runMigrations();
  await seedStarterWorkflows();
  await initRedis();

  const { app, runManager } = await buildApp();

  const shutdown = async () => {
    await runManager.close();
    await app.close();
    await closeRedis();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ port: env.port, host: env.host });
}

start().catch((err) => {
  console.error('Failed to start FlowForge backend:', err);
  process.exit(1);
});
