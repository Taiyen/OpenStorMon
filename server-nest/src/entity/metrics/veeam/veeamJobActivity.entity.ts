import { createSchema, defaultBackupDefinition } from '../CustomSchema';

export const VeeamJobActivity = createSchema({
  schema: 'metrics',
  name: 'metrics_veeam_jobactivity',
  override: defaultBackupDefinition,
  columns: {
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
