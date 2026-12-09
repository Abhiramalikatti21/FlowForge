import type {
  NodeRunLog,
  WorkflowGraph,
  WorkflowRecord,
  WorkflowRunRecord,
  WorkflowRunStatus,
} from '@flowforge/shared';
import { pool } from './pool.js';

export interface CreateWorkflowInput {
  name: string;
  description?: string;
  graph_json: WorkflowGraph;
}

export interface UpdateWorkflowInput {
  name?: string;
  description?: string;
  graph_json?: WorkflowGraph;
}

function mapWorkflowRow(row: Record<string, unknown>): WorkflowRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    description: String(row.description ?? ''),
    graph_json: row.graph_json as WorkflowGraph,
    created_at: new Date(row.created_at as string | Date).toISOString(),
    updated_at: new Date(row.updated_at as string | Date).toISOString(),
  };
}

function mapWorkflowRunRow(row: Record<string, unknown>): WorkflowRunRecord {
  return {
    id: String(row.id),
    workflow_id: String(row.workflow_id),
    status: row.status as WorkflowRunStatus,
    node_logs: (row.node_logs as NodeRunLog[]) ?? [],
    started_at: new Date(row.started_at as string | Date).toISOString(),
    completed_at: row.completed_at
      ? new Date(row.completed_at as string | Date).toISOString()
      : null,
  };
}

export async function listWorkflows(): Promise<WorkflowRecord[]> {
  const result = await pool.query(
    `SELECT id, name, description, graph_json, created_at, updated_at
     FROM workflows
     ORDER BY updated_at DESC`
  );
  return result.rows.map(mapWorkflowRow);
}

export async function getWorkflowById(id: string): Promise<WorkflowRecord | null> {
  const result = await pool.query(
    `SELECT id, name, description, graph_json, created_at, updated_at
     FROM workflows
     WHERE id = $1`,
    [id]
  );
  if (result.rows.length === 0) {
    return null;
  }
  return mapWorkflowRow(result.rows[0]);
}

export async function createWorkflow(
  input: CreateWorkflowInput
): Promise<WorkflowRecord> {
  const result = await pool.query(
    `INSERT INTO workflows (name, description, graph_json)
     VALUES ($1, $2, $3::jsonb)
     RETURNING id, name, description, graph_json, created_at, updated_at`,
    [
      input.name.trim() || 'Untitled Workflow',
      input.description ?? '',
      JSON.stringify(input.graph_json),
    ]
  );
  return mapWorkflowRow(result.rows[0]);
}

export async function updateWorkflow(
  id: string,
  input: UpdateWorkflowInput
): Promise<WorkflowRecord | null> {
  const existing = await getWorkflowById(id);
  if (!existing) {
    return null;
  }

  const nextName =
    input.name !== undefined ? input.name.trim() || existing.name : existing.name;
  const nextDescription =
    input.description !== undefined ? input.description : existing.description;
  const nextGraph =
    input.graph_json !== undefined ? input.graph_json : existing.graph_json;

  const result = await pool.query(
    `UPDATE workflows
     SET name = $2,
         description = $3,
         graph_json = $4::jsonb,
         updated_at = NOW()
     WHERE id = $1
     RETURNING id, name, description, graph_json, created_at, updated_at`,
    [id, nextName, nextDescription, JSON.stringify(nextGraph)]
  );
  return mapWorkflowRow(result.rows[0]);
}

export async function deleteWorkflow(id: string): Promise<boolean> {
  const result = await pool.query(`DELETE FROM workflows WHERE id = $1`, [id]);
  return (result.rowCount ?? 0) > 0;
}

export async function createWorkflowRun(
  workflowId: string
): Promise<WorkflowRunRecord> {
  const result = await pool.query(
    `INSERT INTO workflow_runs (workflow_id, status, node_logs)
     VALUES ($1, 'running', '[]'::jsonb)
     RETURNING id, workflow_id, status, node_logs, started_at, completed_at`,
    [workflowId]
  );
  return mapWorkflowRunRow(result.rows[0]);
}

export async function updateWorkflowRunProgress(
  runId: string,
  nodeLogs: NodeRunLog[]
): Promise<void> {
  await pool.query(
    `UPDATE workflow_runs
     SET node_logs = $2::jsonb
     WHERE id = $1`,
    [runId, JSON.stringify(nodeLogs)]
  );
}

export async function completeWorkflowRun(
  runId: string,
  status: Exclude<WorkflowRunStatus, 'running'>,
  nodeLogs: NodeRunLog[]
): Promise<void> {
  await pool.query(
    `UPDATE workflow_runs
     SET status = $2,
         node_logs = $3::jsonb,
         completed_at = NOW()
     WHERE id = $1`,
    [runId, status, JSON.stringify(nodeLogs)]
  );
}

export async function listWorkflowRuns(
  workflowId: string
): Promise<WorkflowRunRecord[]> {
  const result = await pool.query(
    `SELECT id, workflow_id, status, node_logs, started_at, completed_at
     FROM workflow_runs
     WHERE workflow_id = $1
     ORDER BY started_at DESC
     LIMIT 30`,
    [workflowId]
  );
  return result.rows.map(mapWorkflowRunRow);
}

export async function getWorkflowRunById(
  runId: string
): Promise<WorkflowRunRecord | null> {
  const result = await pool.query(
    `SELECT id, workflow_id, status, node_logs, started_at, completed_at
     FROM workflow_runs
     WHERE id = $1`,
    [runId]
  );
  if (result.rows.length === 0) {
    return null;
  }
  return mapWorkflowRunRow(result.rows[0]);
}
