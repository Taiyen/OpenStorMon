import { createSchema, defaultBackupDefinition } from '../CustomSchema';

/**
 * Base schema for VeeamBR Job metrics
 * Based on Swagger EJobStatus and ESessionResult enums
 *
 * EJobStatus (operational state): Running, Starting, Stopping, Stopped, Enabled, Disabled, Inactive
 * ESessionResult (last run result): None, Success, Warning, Failed
 */
export const baseVeeamBRJobColumns = {
  // Status metrics
  jobs_status: {},
  jobs_active: {},
  // Result metrics (ESessionResult)
  jobs_unknown: {},
  jobs_none: {},
  jobs_success: {},
  jobs_warning: {},
  jobs_fail: {},
  // Duration metrics
  jobs_avg_duration: {},
  jobs_last_duration: {},
  jobs_last_run: {},
  // Transfer metrics (from sessionProgress)
  jobs_transferred: { metricType: 'sum' as const },
  // Extended metrics from sessionProgress
  jobs_processed: {},
  jobs_read: {},
  jobs_processing_rate: {},
  jobs_bottleneck: {},
  jobs_progress: {},
  jobs_objects_count: {},
};

/**
 * Create a job metrics schema with a specific table name
 */
export function createVeeamBRJobMetricsSchema(tableName: string) {
  return createSchema({
    schema: 'metrics',
    name: tableName,
    override: defaultBackupDefinition,
    columns: baseVeeamBRJobColumns,
    // Keep existing tmp range used by current VeeamBR job tables.
    tmpColumns: { avg: [0, 9] },
  });
}
