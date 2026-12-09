import { createContext, useContext } from 'react';
import type { NodeExecutionStatus, TokenUsage } from '@flowforge/shared';

export interface NodeRuntimeState {
  status: NodeExecutionStatus;
  output?: string;
  error?: string;
  durationMs?: number;
  attempts?: number;
  cached?: boolean;
  tokenUsage?: TokenUsage;
}

export interface ExecutionContextValue {
  nodeStates: Record<string, NodeRuntimeState>;
}

export const ExecutionContext = createContext<ExecutionContextValue>({
  nodeStates: {},
});

export function useNodeRuntimeState(nodeId: string): NodeRuntimeState {
  const { nodeStates } = useContext(ExecutionContext);
  return nodeStates[nodeId] ?? { status: 'idle' };
}
