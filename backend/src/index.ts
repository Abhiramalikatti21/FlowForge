import Fastify from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import { env } from './config/env.js';
import { pool, waitForDatabase } from './db/pool.js';
import { runMigrations } from './db/migrate.js';
import { seedStarterWorkflows } from './db/seed.js';
import { createNodeExecutors } from './engine/nodes.js';
import { createLLMProvider } from './llm/factory.js';
import { registerWorkflowRoutes } from './routes/workflows.js';
import { registerWsRoutes } from './routes/ws.js';
import { RunManager } from './services/runManager.js';

export async function buildApp() {
  const app = Fastify({
    logger: true,
  });

  await app.register(cors, {
    origin: env.corsOrigin === '*' ? true : env.corsOrigin.split(','),
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  });

  await app.register(websocket);

  const llmProvider = createLLMProvider();
  const executors = createNodeExecutors(llmProvider);
  const runManager = new RunManager(executors);

  app.get('/health', async (_request, reply) => {
    try {
      await pool.query('SELECT 1');
      return { status: 'ok', database: 'connected' };
    } catch (error) {
      reply.code(503);
      return {
        status: 'error',
        database: 'disconnected',
        message: error instanceof Error ? error.message : 'Unknown DB error',
      };
    }
  });

  registerWorkflowRoutes(app, runManager);
  registerWsRoutes(app, runManager);

  return app;
}

async function start() {
  await waitForDatabase();
  await runMigrations();
  await seedStarterWorkflows();

  const app = await buildApp();

  const shutdown = async () => {
    await app.close();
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
