import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const PureFcport = createSchema({
  schema: 'metrics',
  name: 'metrics_pure_fcport',
  override: defaultStorageDefinition,
  columns: {
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
    error_rate: {},
  },
  tmpColumns: { avg: [0, 11] },
});
