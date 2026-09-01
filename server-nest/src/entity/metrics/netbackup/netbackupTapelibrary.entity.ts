import { createSchema, defaultBackupDefinition } from '../CustomSchema';

export const netbackupTapelibrary = createSchema({
  schema: 'metrics',
  name: 'metrics_netbackup_tapelibrary',
  override: defaultBackupDefinition,
  columns: {
    drive_count: {},
    tape_count: {},
    read: {},
    write: {},
    data_rate: {},
  },
  tmpColumns: { avg: [0, 15] },
});
