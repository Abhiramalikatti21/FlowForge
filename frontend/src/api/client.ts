import type {
  WorkflowGraph,
  WorkflowRecord,
  WorkflowRunRecord,
} from '@flowforge/shared';

export const API_URL = (import.meta.env.VITE_API_URL ?? '')
  .trim()
  .replace(/\/+$/, '');

export const WS_URL = (() => {
  const configured = (import.meta.env.VITE_WS_URL ?? '')
    .trim()
    .replace(/\/+$/, '');
  if (configured) {
    return configured;
  }
  if (API_URL) {
    return API_URL.replace(/^http:/, 'ws:').replace(/^https:/, 'wss:');
  }
  const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${wsProtocol}//${window.location.host}`;
})();

export interface StarterTemplateDto {
  key: string;
  name: string;
  description: string;
  graph_json: WorkflowGraph;
}

export interface KnowledgeCollectionDto {
  collection: string;
  chunkCount: number;
  updatedAt: string;
}

export interface MetricsSnapshotDto {
  runs: {
    total: number;
    completed: number;
    failed: number;
    cancelled: number;
    avgDurationMs: number;
  };
  nodes: {
    executions: number;
    retries: number;
  };
  security: {
    ssrfBlocked: number;
  };
  tokens: {
    prompt: number;
    completion: number;
    total: number;
  };
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly cycleNodeIds?: string[];

  constructor(message: string, status: number, cycleNodeIds?: string[]) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.cycleNodeIds = cycleNodeIds;
  }
}

async function requestJson<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      ...(options?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options?.headers ?? {}),
    },
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const errObj = (parsed ?? {}) as {
      error?: string;
      message?: string;
      cycleNodeIds?: string[];
    };
    throw new ApiError(
      errObj.error || errObj.message || `Request failed (${response.status})`,
      response.status,
      errObj.cycleNodeIds
    );
  }

  return parsed as T;
}

export const api = {
  checkHealth: () =>
    requestJson<{ status: string; database: string }>('/health'),

  listTemplates: () => requestJson<StarterTemplateDto[]>('/api/templates'),

  listWorkflows: () => requestJson<WorkflowRecord[]>('/api/workflows'),

  getWorkflow: (id: string) =>
    requestJson<WorkflowRecord>(`/api/workflows/${id}`),

  createWorkflow: (payload: {
    name: string;
    description?: string;
    graph_json: WorkflowGraph;
  }) =>
    requestJson<WorkflowRecord>('/api/workflows', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateWorkflow: (
    id: string,
    payload: {
      name?: string;
      description?: string;
      graph_json?: WorkflowGraph;
    }
  ) =>
    requestJson<WorkflowRecord>(`/api/workflows/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteWorkflow: (id: string) =>
    requestJson<void>(`/api/workflows/${id}`, {
      method: 'DELETE',
    }),

  runWorkflow: (
    id: string,
    options?: { graph_json?: WorkflowGraph; modelOverride?: string }
  ) =>
    requestJson<{ runId: string }>(`/api/workflows/${id}/run`, {
      method: 'POST',
      body: JSON.stringify(options ?? {}),
    }),

  listWorkflowRuns: (id: string) =>
    requestJson<WorkflowRunRecord[]>(`/api/workflows/${id}/runs`),

  cancelRun: (runId: string) =>
    requestJson<{ runId: string; cancelled: boolean }>(
      `/api/runs/${runId}/cancel`,
      { method: 'POST' }
    ),

  updateRunModel: (runId: string, model: string) =>
    requestJson<{ runId: string; model: string }>(`/api/runs/${runId}/model`, {
      method: 'PATCH',
      body: JSON.stringify({ model }),
    }),

  triggerWebhook: (workflowId: string, payload: unknown) =>
    requestJson<{ runId: string; workflowId: string; status: string }>(
      `/api/hooks/${workflowId}`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  listKnowledgeCollections: () =>
    requestJson<KnowledgeCollectionDto[]>('/api/knowledge'),

  deleteKnowledgeCollection: (collection: string) =>
    requestJson<{ collection: string; deleted: number }>(
      `/api/knowledge/${encodeURIComponent(collection)}`,
      { method: 'DELETE' }
    ),

  getMetrics: () => requestJson<MetricsSnapshotDto>('/api/metrics'),
};
