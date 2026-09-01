import { createSchema, CustomColumnOptions, defaultBackupDefinition } from '../CustomSchema';

/**
 * Commvault Device (CommCell) metrics
 * Aggregated metrics at device/system level
 */
export interface ICommvaultDeviceMetric {
  time: Date;
  item_id: string;                  // Device ID (hostcfg_id)

  // Job aggregation metrics
  jobs_running: number;             // Count of running jobs
  jobs_completed: number;           // Count of completed jobs
  jobs_failed: number;              // Count of failed jobs
  jobs_pending: number;             // Count of pending jobs
  jobs_killed: number;              // Count of killed jobs
  jobs_total: number;               // Total count of all jobs

  // Storage aggregation metrics (sum across all storage)
  capacity_total: number;           // Total storage capacity in bytes
  capacity_free: number;            // Total free space in bytes
  capacity_used: number;            // Total used space in bytes
  capacity_used_percent: number;    // Overall used percentage
  size_on_disk: number;             // Physical size on disk after dedup/compression in bytes
  dedupe_savings_percent: number;   // Average dedupe savings across all storage

  // Reserved for future metrics (used during migrations)
  // These are NEVER generated in runtime performance collection
  tmp0?: number;
  tmp1?: number;
  tmp2?: number;
  tmp3?: number;
  tmp4?: number;
  tmp5?: number;
  tmp6?: number;
  tmp7?: number;
  tmp8?: number;
  tmp9?: number;
  tmp10?: number;
  tmp11?: number;
  tmp12?: number;
  tmp13?: number;
}

const defaultDefinition: CustomColumnOptions = {
  type: 'float8',
};

export const CommvaultDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_commvault_device',
  override: defaultBackupDefinition,
  columns: {
    // Job metrics
    jobs_running: defaultDefinition,
    jobs_completed: defaultDefinition,
    jobs_failed: defaultDefinition,
    jobs_pending: defaultDefinition,
    jobs_killed: defaultDefinition,
    jobs_total: defaultDefinition,
    // Storage metrics
    capacity_total: defaultDefinition,
    capacity_free: defaultDefinition,
    capacity_used: defaultDefinition,
    capacity_used_percent: defaultDefinition,
    size_on_disk: defaultDefinition,
    dedupe_savings_percent: defaultDefinition,
  },
  tmpColumns: { avg: [0, 13] },
});
