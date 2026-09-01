import { createSchema, defaultBackupDefinition } from '../CustomSchema';

export const IbmtsmPool = createSchema({
  schema: 'metrics',
  name: 'metrics_ibmtsm_pool',
  override: { ...defaultBackupDefinition, withoutMinValues: true },
  columns: {
    capacity_total: {},
    capacity_free: {},
    capacity_used: {},
    scratch_max: {},
    scratch_used: {},
    utilization_percent: {},
  },
  tmpColumns: { avg: [0, 15] },
});
