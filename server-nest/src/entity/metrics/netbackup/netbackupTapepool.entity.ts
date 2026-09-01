import { createSchema, defaultBackupDefinition } from '../CustomSchema';

export const netbackupTapepool = createSchema({
  schema: 'metrics',
  name: 'metrics_netbackup_tapepool',
  override: defaultBackupDefinition,
  columns: {
    tape_count: {},
    tape_active: {},
  },
  tmpColumns: { avg: [0, 15] },
});
