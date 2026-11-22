import { IDefaultSubsystem } from '@metrics/Classes';

export interface IVirtualizationSubsystem extends IDefaultSubsystem {
  // Capacity metrics for predictions and capacity table generation
  prediction?: {
    capacity?: {
      free: string;
      used: string;
      total: string;
      tabName?: string; // optional tab name with item capacity for URL generation
    };
    // Metrics for CPU/memory Trends predictions. `maxMetric` is a time-series metric column to read
    // the current max from; `maxValue` is a fixed constant (e.g. a percent-based metric capped at 100)
    // for platforms with no separate max-tracking metric. Exactly one of the two should be set.
    // Which Trends.ts grouping this hw_type/subsystem belongs to. Required whenever cpu or memory is set.
    trendLevel?: 'cluster' | 'node' | 'vm';
    cpu?: {
      metric: string;
      maxMetric?: string;
      maxValue?: number;
    };
    memory?: {
      metric: string;
      maxMetric?: string;
      maxValue?: number;
      // The metrics live on the mapped OS agent (agent_mappings), not on the item itself: the
      // prediction is computed on the agent item and reported for the mapped item; unmapped items get none.
      viaAgent?: boolean;
    };
  };
}
