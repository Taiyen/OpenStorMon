import { createSchema, defaultBackupDefinition } from '../CustomSchema';

export const IbmtsmDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_ibmtsm_drive',
  override: { ...defaultBackupDefinition, withoutMinValues: true },
  columns: {
    usage: {},
    usage_max: { metricType: 'max' },
  },
  tmpColumns: { avg: [0, 7], sum: [8, 9], max: [10, 15] },
});
