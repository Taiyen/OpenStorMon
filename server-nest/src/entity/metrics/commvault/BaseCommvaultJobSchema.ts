import { createSchema, CustomColumnOptions, defaultBackupDefinition } from '../CustomSchema';

/**
 * Base interface for Commvault Job metrics - FOR ACTIVE JOBS ONLY
 * All size values in BYTES, all time values in SECONDS
 * Only NUMERIC metrics - NO strings, NO timestamps (those are in configuration)
 *
 * Contains BOTH new optimized metrics AND legacy metrics for compatibility
 */
export interface ICommvaultJobMetric {
  time: Date;
  item_id: string;

  // === COMMON METRICS ===
  percent_complete: number;         // The progress of the job shown as a percentage (0-100)
  job_elapsed_time: number;         // The time in seconds that the job has been running
  size_of_application: number;      // The amount of application data that has been protected so far (bytes)
  files_per_second: number;         // File transfer rate (files/second)
  num_of_files_transferred: number; // The number of files transferred so far
  current_throughput_bps: number;   // Instantaneous data transfer rate (bytes/second)
  average_throughput_bps: number;   // Average data transfer rate since job start (bytes/second)

  // === STATUS METRICS ===
  jobs_running: number;             // 1 if status=Running, else 0
  jobs_completed: number;           // 1 if status=Completed, else 0
  jobs_failed: number;              // 1 if status=Failed, else 0
  jobs_pending: number;             // 1 if status=Pending/Waiting, else 0
  jobs_killed: number;              // 1 if status=Killed, else 0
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

/**
 * Create a job metrics schema with a specific table name
 */
export function createJobMetricsSchema(tableName: string) {
  return createSchema({
    schema: 'metrics',
    name: tableName,
    override: defaultBackupDefinition,
    columns: {
      // === COMMON METRICS ===
      percent_complete: defaultDefinition,
      job_elapsed_time: defaultDefinition,
      size_of_application: defaultDefinition,
      files_per_second: defaultDefinition,
      num_of_files_transferred: defaultDefinition,
      current_throughput_bps: defaultDefinition,
      average_throughput_bps: defaultDefinition,
      // === STATUS METRICS ===
      jobs_running: defaultDefinition,
      jobs_completed: defaultDefinition,
      jobs_failed: defaultDefinition,
      jobs_pending: defaultDefinition,
      jobs_killed: defaultDefinition,
    },
    tmpColumns: { avg: [0, 13] },
  });
}
