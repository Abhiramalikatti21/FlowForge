export class GraphValidationError extends Error {
  public readonly statusCode = 400;

  constructor(message: string) {
    super(message);
    this.name = 'GraphValidationError';
  }
}

export class CycleDetectedError extends GraphValidationError {
  public readonly cycleNodeIds: string[];

  constructor(cycleNodeIds: string[] = []) {
    const suffix =
      cycleNodeIds.length > 0 ? ` (nodes: ${cycleNodeIds.join(', ')})` : '';
    super(`Workflow graph contains a cycle and cannot be executed as a DAG${suffix}.`);
    this.name = 'CycleDetectedError';
    this.cycleNodeIds = cycleNodeIds;
  }
}
