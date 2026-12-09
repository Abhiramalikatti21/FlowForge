import type { WorkflowEdge, WorkflowGraph, WorkflowNode } from '@flowforge/shared';
import { CycleDetectedError, GraphValidationError } from './errors.js';

export interface TopologicalSortResult {
  orderedNodeIds: string[];
  nodeMap: Map<string, WorkflowNode>;
  outgoingEdges: Map<string, WorkflowEdge[]>;
  incomingEdges: Map<string, WorkflowEdge[]>;
}

/**
 * Validates the workflow graph and computes a deterministic topological order
 * using Kahn's Algorithm. Throws CycleDetectedError (HTTP 400) if a cycle exists.
 */
export function validateAndSortGraph(
  graph: WorkflowGraph
): TopologicalSortResult {
  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) {
    throw new GraphValidationError('Workflow graph must contain nodes and edges arrays.');
  }

  const nodeMap = new Map<string, WorkflowNode>();
  const outgoingEdges = new Map<string, WorkflowEdge[]>();
  const incomingEdges = new Map<string, WorkflowEdge[]>();
  const inDegree = new Map<string, number>();

  for (const node of graph.nodes) {
    if (!node.id) {
      throw new GraphValidationError('Every node must have a non-empty id.');
    }
    if (nodeMap.has(node.id)) {
      throw new GraphValidationError(`Duplicate node id detected: "${node.id}".`);
    }
    nodeMap.set(node.id, node);
    outgoingEdges.set(node.id, []);
    incomingEdges.set(node.id, []);
    inDegree.set(node.id, 0);
  }

  for (const edge of graph.edges) {
    if (!nodeMap.has(edge.source)) {
      throw new GraphValidationError(
        `Edge "${edge.id}" references missing source node "${edge.source}".`
      );
    }
    if (!nodeMap.has(edge.target)) {
      throw new GraphValidationError(
        `Edge "${edge.id}" references missing target node "${edge.target}".`
      );
    }
    if (edge.source === edge.target) {
      throw new CycleDetectedError([edge.source]);
    }

    outgoingEdges.get(edge.source)!.push(edge);
    incomingEdges.get(edge.target)!.push(edge);
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
  }

  // Kahn's algorithm queue seeded with all zero in-degree nodes
  const queue: string[] = [];
  for (const node of graph.nodes) {
    if ((inDegree.get(node.id) ?? 0) === 0) {
      queue.push(node.id);
    }
  }

  const orderedNodeIds: string[] = [];
  while (queue.length > 0) {
    const currentId = queue.shift()!;
    orderedNodeIds.push(currentId);

    for (const edge of outgoingEdges.get(currentId) ?? []) {
      const nextDegree = (inDegree.get(edge.target) ?? 0) - 1;
      inDegree.set(edge.target, nextDegree);
      if (nextDegree === 0) {
        queue.push(edge.target);
      }
    }
  }

  if (orderedNodeIds.length !== graph.nodes.length) {
    const visited = new Set(orderedNodeIds);
    const remainingIds = graph.nodes
      .filter((n) => !visited.has(n.id))
      .map((n) => n.id);
    throw new CycleDetectedError(remainingIds);
  }

  return {
    orderedNodeIds,
    nodeMap,
    outgoingEdges,
    incomingEdges,
  };
}
