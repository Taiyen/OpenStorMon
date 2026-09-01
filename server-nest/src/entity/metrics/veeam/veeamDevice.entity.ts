import { createSchema, defaultBackupDefinition } from '../CustomSchema';

export const VeeamDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_veeam_device',
  override: defaultBackupDefinition,
  columns: {
    capacity_free: {},
    capacity_total: {},
    capacity_used: {},
    capacity_used_percent: {},
    jobs_unknown: {},
    jobs_none: {},
    jobs_success: {},
    jobs_warning: {},
    jobs_fail: {},
    jobs_active: {},
    jobs_transferred: { metricType: 'sum' },
  },
  tmpColumns: { avg: [0, 9] },
});
