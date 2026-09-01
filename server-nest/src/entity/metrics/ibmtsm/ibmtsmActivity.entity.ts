import { createSchema, defaultBackupDefinition } from '../CustomSchema';

export const IbmtsmActivity = createSchema({
  schema: 'metrics',
  name: 'metrics_ibmtsm_activity',
  override: { ...defaultBackupDefinition, withoutMinValues: true },
  columns: {
    files_failed: {},
    capacity_used: {},
    capacity_protected: {},
    files_affected: {},
    capacity_written: {},
    files_examined: {},
    compression_saving: {},
  },
  tmpColumns: { avg: [0, 15] },
});
