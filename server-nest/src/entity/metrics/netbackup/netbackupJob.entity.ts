import { createSchema, defaultBackupDefinition } from '../CustomSchema';

export const netbackupJob = createSchema({
  schema: 'metrics',
  name: 'metrics_netbackup_job',
  override: defaultBackupDefinition,
  columns: {
    jobs_success: {},
    jobs_partial: {},
    jobs_active: {},
    jobs_fail: {},
  },
  tmpColumns: { avg: [0, 15] },
});
