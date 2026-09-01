import { createSchema, defaultBackupDefinition } from '../CustomSchema';

export const IbmtsmLibrary = createSchema({
  schema: 'metrics',
  name: 'metrics_ibmtsm_library',
  override: { ...defaultBackupDefinition, withoutMinValues: true },
  columns: {
    private: {},
    scratch: {},
    scratch_ratio: {},
    utilization_percent: {},
  },
  tmpColumns: { avg: [0, 15] },
});
