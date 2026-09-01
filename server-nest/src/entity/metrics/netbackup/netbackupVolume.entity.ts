import { createSchema, defaultBackupDefinition } from '../CustomSchema';

export const netbackupVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_netbackup_volume',
  override: defaultBackupDefinition,
  columns: {
    read: {},
    write: {},
    data_rate: {},
    capacity_total: {},
    capacity_free: {},
    capacity_used: {},
    capacity_used_percent: {},
    jobs_success: {},
    jobs_fail: {},
  },
  tmpColumns: { avg: [0, 15] },
});
