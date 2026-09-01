import { createSchema, defaultBackupDefinition } from '../CustomSchema';

export const netbackupTapedrive = createSchema({
  schema: 'metrics',
  name: 'metrics_netbackup_tapedrive',
  override: defaultBackupDefinition,
  columns: {
    read: {},
    write: {},
    data_rate: {},
    mounts: {},
  },
  tmpColumns: { avg: [0, 15] },
});
