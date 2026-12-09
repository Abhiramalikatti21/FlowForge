import type { WorkflowGraph, WsExecutionEvent } from '@flowforge/shared';
import {
  completeWorkflowRun,
  getWorkflowRunById,
} from '../db/workflowsRepo.js';
import {
  executeWorkflowGraph,
  type NodeExecutorMap,
} from '../engine/executor.js';

export interface WebSocketClient {
  readonly readyState: number;
  send(data: string): void;
  on(event: 'close', listener: () => void): unknown;
}

interface ActiveRunState {
  events: WsExecutionEvent[];
  clients: Set<WebSocketClient>;
  completed: boolean;
}

const BUFFER_TTL_MS = 120_000;

export class RunManager {
  private readonly runs = new Map<string, ActiveRunState>();
  private readonly executors: NodeExecutorMap;

  constructor(executors: NodeExecutorMap) {
    this.executors = executors;
  }

  public startRun(runId: string, graph: WorkflowGraph): void {
    const state: ActiveRunState = {
      events: [],
      clients: new Set<WebSocketClient>(),
      completed: false,
    };
    this.runs.set(runId, state);

    setImmediate(() => {
      void this.executeAndPersist(runId, graph, state);
    });
  }

  private async executeAndPersist(
    runId: string,
    graph: WorkflowGraph,
    state: ActiveRunState
  ): Promise<void> {
    try {
      const result = await executeWorkflowGraph({
        runId,
        graph,
        executors: this.executors,
        onEvent: (event) => {
          this.broadcast(state, event);
        },
      });

      await completeWorkflowRun(runId, result.status, result.nodeLogs);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`Run ${runId} failed unexpectedly:`, err);
      const fallbackEvent: WsExecutionEvent = {
        type: 'run:complete',
        runId,
        status: 'failed',
        totalDurationMs: 0,
        outputs: {},
      };
      this.broadcast(state, fallbackEvent);
      await completeWorkflowRun(runId, 'failed', [
        {
          nodeId: 'system',
          status: 'error',
          error: message,
          timestamp: new Date().toISOString(),
        },
      ]).catch((dbErr) => {
        console.error(`Failed to persist error for run ${runId}:`, dbErr);
      });
    } finally {
      state.completed = true;
      setTimeout(() => {
        this.runs.delete(runId);
      }, BUFFER_TTL_MS).unref();
    }
  }

  private broadcast(state: ActiveRunState, event: WsExecutionEvent): void {
    state.events.push(event);
    const payload = JSON.stringify(event);

    for (const client of state.clients) {
      if (client.readyState === 1) {
        client.send(payload);
      }
    }
  }

  public async attachClient(
    runId: string,
    socket: WebSocketClient
  ): Promise<void> {
    const state = this.runs.get(runId);
    if (state) {
      for (const pastEvent of state.events) {
        if (socket.readyState === 1) {
          socket.send(JSON.stringify(pastEvent));
        }
      }

      if (!state.completed) {
        state.clients.add(socket);
        socket.on('close', () => {
          state.clients.delete(socket);
        });
      }
      return;
    }

    // Fallback if run already aged out of memory buffer: check DB
    const dbRun = await getWorkflowRunById(runId);
    if (dbRun && dbRun.status !== 'running' && socket.readyState === 1) {
      const outputs: Record<string, string> = {};
      for (const log of dbRun.node_logs) {
        if (log.status === 'success' && log.output !== undefined) {
          outputs[log.nodeId] = log.output;
        }
      }
      const summary: WsExecutionEvent = {
        type: 'run:complete',
        runId: dbRun.id,
        status: dbRun.status,
        totalDurationMs: 0,
        outputs,
      };
      socket.send(JSON.stringify(summary));
    }
  }
}
