import { createSchema, defaultBackupDefinition } from '../CustomSchema';

export const netbackupHost = createSchema({
  schema: 'metrics',
  name: 'metrics_netbackup_host',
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
    dedup_ratio: {},
    catalog_size: {},
    catalog_files: {},
  },
  tmpColumns: { avg: [3, 15] },
});
