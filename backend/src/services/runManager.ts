import { Queue, Worker, type Job } from 'bullmq';
import type { WorkflowGraph, WsExecutionEvent } from '@flowforge/shared';
import {
  completeWorkflowRun,
  getWorkflowRunById,
} from '../db/workflowsRepo.js';
import {
  executeWorkflowGraph,
  type NodeExecutorMap,
} from '../engine/executor.js';
import {
  createBullMqConnection,
  getRedisClient,
  getRedisPubClient,
  getRedisSubClient,
  isRedisReady,
} from '../redis/client.js';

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

interface RunJobData {
  runId: string;
  graph: WorkflowGraph;
  modelOverride?: string;
}

const BUFFER_TTL_SECONDS = 300;
const MEMORY_TTL_MS = 120_000;
const RUN_QUEUE_NAME = 'flowforge-runs';

function runEventsListKey(runId: string): string {
  return `flowforge:run:events:${runId}`;
}

function runPubSubChannel(runId: string): string {
  return `flowforge:run:channel:${runId}`;
}

function runCancelChannel(runId: string): string {
  return `flowforge:run:cancel:${runId}`;
}

function runModelUpdateChannel(runId: string): string {
  return `flowforge:run:model_update:${runId}`;
}

export class RunManager {
  private readonly runs = new Map<string, ActiveRunState>();
  private readonly abortControllers = new Map<string, AbortController>();
  private readonly runModelOverrides = new Map<string, string>();
  private readonly channelSubscribers = new Map<string, Set<WebSocketClient>>();
  private readonly executors: NodeExecutorMap;

  private queue: Queue<RunJobData> | null = null;
  private worker: Worker<RunJobData> | null = null;
  private subListenerAttached = false;

  constructor(executors: NodeExecutorMap) {
    this.executors = executors;
  }

  /**
   * Initializes BullMQ queue/worker and Redis Pub/Sub listener if Redis is connected.
   */
  public async initDistributed(): Promise<void> {
    if (!isRedisReady()) {
      return;
    }

    const queueConn = createBullMqConnection();
    const workerConn = createBullMqConnection();
    if (!queueConn || !workerConn) {
      return;
    }

    this.queue = new Queue<RunJobData>(RUN_QUEUE_NAME, {
      connection: queueConn,
      defaultJobOptions: {
        removeOnComplete: 100,
        removeOnFail: 100,
      },
    });

    this.worker = new Worker<RunJobData>(
      RUN_QUEUE_NAME,
      async (job: Job<RunJobData>) => {
        const { runId, graph, modelOverride } = job.data;
        const state = this.getOrCreateMemoryState(runId);
        await this.executeAndPersist(runId, graph, state, modelOverride);
      },
      {
        connection: workerConn,
        concurrency: 4,
      }
    );

    this.worker.on('error', (err) => {
      console.error('BullMQ worker error:', err);
    });

    const sub = getRedisSubClient();
    if (sub && !this.subListenerAttached) {
      this.subListenerAttached = true;
      sub.on('message', (channel: string, message: string) => {
        if (channel.startsWith('flowforge:run:cancel:')) {
          const runId = channel.slice('flowforge:run:cancel:'.length);
          this.abortControllers.get(runId)?.abort();
          return;
        }

        if (channel.startsWith('flowforge:run:model_update:')) {
          const runId = channel.slice('flowforge:run:model_update:'.length);
          if (message.trim()) {
            this.runModelOverrides.set(runId, message.trim());
          } else {
            this.runModelOverrides.delete(runId);
          }
          return;
        }

        const clients = this.channelSubscribers.get(channel);
        if (!clients) return;
        for (const client of clients) {
          if (client.readyState === 1) {
            client.send(message);
          }
        }
      });
    }
  }

  private getOrCreateMemoryState(runId: string): ActiveRunState {
    let state = this.runs.get(runId);
    if (!state) {
      state = {
        events: [],
        clients: new Set<WebSocketClient>(),
        completed: false,
      };
      this.runs.set(runId, state);
    }
    return state;
  }

  public startRun(
    runId: string,
    graph: WorkflowGraph,
    modelOverride?: string
  ): void {
    const state = this.getOrCreateMemoryState(runId);
    const cleanedModel = modelOverride?.trim();
    if (cleanedModel) {
      this.runModelOverrides.set(runId, cleanedModel);
    }

    if (this.queue && isRedisReady()) {
      void this.queue
        .add(
          'execute-workflow',
          { runId, graph, modelOverride: cleanedModel },
          { jobId: runId }
        )
        .catch((err) => {
          console.error(
            `Failed to enqueue run ${runId} in BullMQ, running locally:`,
            err
          );
          setImmediate(() => {
            void this.executeAndPersist(runId, graph, state, cleanedModel);
          });
        });
      return;
    }

    setImmediate(() => {
      void this.executeAndPersist(runId, graph, state, cleanedModel);
    });
  }

  public async setRunModelOverride(
    runId: string,
    model: string
  ): Promise<void> {
    const trimmed = model.trim();
    if (trimmed) {
      this.runModelOverrides.set(runId, trimmed);
    } else {
      this.runModelOverrides.delete(runId);
    }

    const pub = getRedisPubClient();
    if (pub && isRedisReady()) {
      await pub.publish(runModelUpdateChannel(runId), trimmed);
    }

    const state = this.getOrCreateMemoryState(runId);
    await this.broadcast(runId, state, {
      type: 'run:model_changed',
      runId,
      model: trimmed || 'default',
      timestamp: new Date().toISOString(),
    });
  }

  public async cancelRun(runId: string): Promise<boolean> {
    this.abortControllers.get(runId)?.abort();
    const pub = getRedisPubClient();
    if (pub && isRedisReady()) {
      await pub.publish(runCancelChannel(runId), 'cancel');
    }
    return this.abortControllers.has(runId) || isRedisReady();
  }

  private async executeAndPersist(
    runId: string,
    graph: WorkflowGraph,
    state: ActiveRunState,
    initialModelOverride?: string
  ): Promise<void> {
    const controller = new AbortController();
    this.abortControllers.set(runId, controller);

    if (initialModelOverride && !this.runModelOverrides.has(runId)) {
      this.runModelOverrides.set(runId, initialModelOverride);
    }

    const sub = getRedisSubClient();
    const cancelChan = runCancelChannel(runId);
    const modelChan = runModelUpdateChannel(runId);
    if (sub && isRedisReady()) {
      await sub.subscribe(cancelChan, modelChan).catch(() => {});
    }

    try {
      const result = await executeWorkflowGraph({
        runId,
        graph,
        executors: this.executors,
        signal: controller.signal,
        getModelOverride: () => this.runModelOverrides.get(runId),
        onEvent: (event) => {
          void this.broadcast(runId, state, event);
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
      await this.broadcast(runId, state, fallbackEvent);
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
      this.abortControllers.delete(runId);
      this.runModelOverrides.delete(runId);
      if (sub && isRedisReady()) {
        await sub.unsubscribe(cancelChan, modelChan).catch(() => {});
      }
      setTimeout(() => {
        this.runs.delete(runId);
      }, MEMORY_TTL_MS).unref();
    }
  }

  private async broadcast(
    runId: string,
    state: ActiveRunState,
    event: WsExecutionEvent
  ): Promise<void> {
    state.events.push(event);
    const payload = JSON.stringify(event);

    const redisCmd = getRedisClient();
    const redisPub = getRedisPubClient();

    if (redisCmd && redisPub && isRedisReady()) {
      try {
        const listKey = runEventsListKey(runId);
        await redisCmd.rpush(listKey, payload);
        await redisCmd.expire(listKey, BUFFER_TTL_SECONDS);
        await redisPub.publish(runPubSubChannel(runId), payload);
        return;
      } catch {
        // Fallback to local memory client set if Redis publish fails
      }
    }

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
    const redisCmd = getRedisClient();
    const redisSub = getRedisSubClient();

    if (redisCmd && redisSub && isRedisReady()) {
      const listKey = runEventsListKey(runId);
      const channel = runPubSubChannel(runId);

      let set = this.channelSubscribers.get(channel);
      if (!set) {
        set = new Set<WebSocketClient>();
        this.channelSubscribers.set(channel, set);
        await redisSub.subscribe(channel);
      }
      set.add(socket);

      const pastPayloads = await redisCmd.lrange(listKey, 0, -1);
      let alreadyComplete = false;
      for (const raw of pastPayloads) {
        if (socket.readyState === 1) {
          socket.send(raw);
        }
        try {
          const parsed = JSON.parse(raw) as WsExecutionEvent;
          if (parsed.type === 'run:complete') {
            alreadyComplete = true;
          }
        } catch {
          // Ignore malformed entry
        }
      }

      if (alreadyComplete) {
        set.delete(socket);
        if (set.size === 0) {
          this.channelSubscribers.delete(channel);
          await redisSub.unsubscribe(channel).catch(() => {});
        }
        return;
      }

      socket.on('close', () => {
        const clients = this.channelSubscribers.get(channel);
        if (!clients) return;
        clients.delete(socket);
        if (clients.size === 0) {
          this.channelSubscribers.delete(channel);
          void redisSub.unsubscribe(channel).catch(() => {});
        }
      });
      return;
    }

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

  public async close(): Promise<void> {
    if (this.worker) {
      await this.worker.close();
      this.worker = null;
    }
    if (this.queue) {
      await this.queue.close();
      this.queue = null;
    }
  }
}
