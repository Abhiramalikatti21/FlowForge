export interface TokenMetricsSummary {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

class MetricsCollector {
  private totalRuns = 0;
  private completedRuns = 0;
  private failedRuns = 0;
  private cancelledRuns = 0;
  private totalNodeExecutions = 0;
  private totalRetries = 0;
  private ssrfBlockedCount = 0;
  private totalRunDurationMs = 0;
  private promptTokens = 0;
  private completionTokens = 0;
  private totalTokens = 0;

  recordRunStart(): void {
    this.totalRuns += 1;
  }

  recordRunComplete(
    status: 'completed' | 'failed',
    durationMs: number,
    cancelled = false
  ): void {
    this.totalRunDurationMs += Math.max(0, durationMs);
    if (cancelled) {
      this.cancelledRuns += 1;
    } else if (status === 'completed') {
      this.completedRuns += 1;
    } else {
      this.failedRuns += 1;
    }
  }

  recordNodeExecution(attempts = 1): void {
    this.totalNodeExecutions += 1;
    if (attempts > 1) {
      this.totalRetries += attempts - 1;
    }
  }

  recordTokens(usage?: Partial<TokenMetricsSummary>): void {
    if (!usage) return;
    this.promptTokens += usage.promptTokens ?? 0;
    this.completionTokens += usage.completionTokens ?? 0;
    this.totalTokens += usage.totalTokens ?? 0;
  }

  recordSsrfBlocked(): void {
    this.ssrfBlockedCount += 1;
  }

  getSnapshot() {
    const finishedRuns =
      this.completedRuns + this.failedRuns + this.cancelledRuns;
    return {
      runs: {
        total: this.totalRuns,
        completed: this.completedRuns,
        failed: this.failedRuns,
        cancelled: this.cancelledRuns,
        avgDurationMs:
          finishedRuns > 0
            ? Math.round(this.totalRunDurationMs / finishedRuns)
            : 0,
      },
      nodes: {
        executions: this.totalNodeExecutions,
        retries: this.totalRetries,
      },
      security: {
        ssrfBlocked: this.ssrfBlockedCount,
      },
      tokens: {
        prompt: this.promptTokens,
        completion: this.completionTokens,
        total: this.totalTokens,
      },
    };
  }

  toPrometheusText(): string {
    const s = this.getSnapshot();
    return [
      '# HELP flowforge_runs_total Total workflow runs started',
      '# TYPE flowforge_runs_total counter',
      `flowforge_runs_total ${s.runs.total}`,
      `flowforge_runs_completed_total ${s.runs.completed}`,
      `flowforge_runs_failed_total ${s.runs.failed}`,
      `flowforge_runs_cancelled_total ${s.runs.cancelled}`,
      `flowforge_run_avg_duration_ms ${s.runs.avgDurationMs}`,
      `flowforge_node_executions_total ${s.nodes.executions}`,
      `flowforge_node_retries_total ${s.nodes.retries}`,
      `flowforge_ssrf_blocked_total ${s.security.ssrfBlocked}`,
      `flowforge_llm_prompt_tokens_total ${s.tokens.prompt}`,
      `flowforge_llm_completion_tokens_total ${s.tokens.completion}`,
      `flowforge_llm_total_tokens_total ${s.tokens.total}`,
    ].join('\n');
  }
}

export const metrics = new MetricsCollector();
