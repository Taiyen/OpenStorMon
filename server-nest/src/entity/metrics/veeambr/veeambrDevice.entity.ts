import { createSchema, defaultBackupDefinition } from '../CustomSchema';

/**
 * VeeamBR Device (Server) metrics
 * Aggregated metrics at device/system level
 *
 * Based on Swagger enums:
 * - EJobStatus: Running, Starting, Stopping, Stopped, Enabled, Disabled, Inactive
 * - ESessionResult: None, Success, Warning, Failed
 */
export const VeeamBRDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_veeambr_device',
  override: defaultBackupDefinition,
  columns: {
    // Job operational status metrics
    jobs_total: {},
    jobs_running: {},
    jobs_active: {},
    // Job result metrics (ESessionResult)
    jobs_unknown: {},
    jobs_none: {},
    jobs_success: {},
    jobs_warning: {},
    jobs_fail: {},
    // Repository metrics
    capacity_total: {},
    capacity_free: {},
    capacity_used: {},
    capacity_used_percent: {},
    // Transferred data
    jobs_transferred: { metricType: 'sum' },
  },
  tmpColumns: { avg: [0, 9] },
});
