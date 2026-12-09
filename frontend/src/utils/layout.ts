import type { Edge } from '@xyflow/react';
import type { FlowNode } from '../components/CustomNode';

const X_SPACING = 320;
const Y_SPACING = 175;
const START_X = 60;
const START_Y = 80;

/**
 * Repositions workflow nodes into clean left-to-right topological columns
 * (handling disconnected components and cyclic edges gracefully).
 */
export function computeTidyLayout(
  nodes: FlowNode[],
  edges: Edge[]
): FlowNode[] {
  if (nodes.length === 0) return nodes;

  const nodeIds = new Set(nodes.map((n) => n.id));
  const inDegree = new Map<string, number>();
  const outgoing = new Map<string, string[]>();

  for (const node of nodes) {
    inDegree.set(node.id, 0);
    outgoing.set(node.id, []);
  }

  for (const edge of edges) {
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) continue;
    if (edge.source === edge.target) continue;
    outgoing.get(edge.source)!.push(edge.target);
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
  }

  // Kahn's topological longest-path level assignment
  const level = new Map<string, number>();
  const queue: string[] = [];

  for (const node of nodes) {
    if ((inDegree.get(node.id) ?? 0) === 0) {
      level.set(node.id, 0);
      queue.push(node.id);
    }
  }

  let visitedCount = 0;
  while (queue.length > 0) {
    const current = queue.shift()!;
    visitedCount += 1;
    const currentLevel = level.get(current) ?? 0;

    for (const nextId of outgoing.get(current) ?? []) {
      const candidateLevel = currentLevel + 1;
      if (candidateLevel > (level.get(nextId) ?? 0)) {
        level.set(nextId, candidateLevel);
      }
      const nextDeg = (inDegree.get(nextId) ?? 0) - 1;
      inDegree.set(nextId, nextDeg);
      if (nextDeg === 0) {
        queue.push(nextId);
      }
    }
  }

  // Fallback for any nodes involved in cycles so every node gets a clean column
  if (visitedCount < nodes.length) {
    let maxLevel = 0;
    for (const val of level.values()) {
      if (val > maxLevel) maxLevel = val;
    }
    let extraCol = maxLevel + 1;
    for (const node of nodes) {
      if (!level.has(node.id)) {
        level.set(node.id, extraCol);
        extraCol += 1;
      }
    }
  }

  // Group nodes by level and preserve relative vertical order
  const columns = new Map<number, FlowNode[]>();
  for (const node of nodes) {
    const colIdx = level.get(node.id) ?? 0;
    const list = columns.get(colIdx) ?? [];
    list.push(node);
    columns.set(colIdx, list);
  }

  const nextPositions = new Map<string, { x: number; y: number }>();
  for (const [colIdx, colNodes] of columns.entries()) {
    colNodes.sort((a, b) => a.position.y - b.position.y);
    colNodes.forEach((node, indexInLevel) => {
      nextPositions.set(node.id, {
        x: START_X + colIdx * X_SPACING,
        y: START_Y + indexInLevel * Y_SPACING,
      });
    });
  }

  return nodes.map((node) => ({
    ...node,
    position: nextPositions.get(node.id) ?? node.position,
  }));
}
