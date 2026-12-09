import type { FastifyInstance } from 'fastify';
import type { RunManager } from '../services/runManager.js';

export function registerWsRoutes(
  app: FastifyInstance,
  runManager: RunManager
): void {
  app.get<{ Params: { runId: string } }>(
    '/ws/runs/:runId',
    { websocket: true },
    (socket, request) => {
      const { runId } = request.params;
      void runManager.attachClient(runId, socket).catch((err) => {
        request.log.error(err, 'Failed to attach WebSocket client');
        if (socket.readyState === 1) {
          socket.close(1011, 'Internal server error');
        }
      });
    }
  );
}
