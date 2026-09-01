import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const HnasFcport = createSchema({
  schema: 'metrics',
  name: 'metrics_hnas_fcport',
  override: defaultStorageDefinition,
  columns: {
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 10] },
});
