import { createSchema, defaultBackupDefinition } from '../CustomSchema';

export const netbackupTape = createSchema({
  schema: 'metrics',
  name: 'metrics_netbackup_tape',
  override: defaultBackupDefinition,
  columns: {
    read: {},
    write: {},
    data_rate: {},
    mounts: {},
    used: {},
    images: {},
    restores: {},
    utilization: {},
  },
  tmpColumns: { avg: [0, 15] },
});
