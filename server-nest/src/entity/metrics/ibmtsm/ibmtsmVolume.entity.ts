import { createSchema, defaultBackupDefinition } from '../CustomSchema';

export const IbmtsmVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_ibmtsm_volume',
  override: { ...defaultBackupDefinition, withoutMinValues: true },
  columns: {
    capacity_total: {},
    capacity_free: {},
    capacity_used: {},
    utilization_percent: {},
  },
  tmpColumns: { avg: [0, 15] },
});
