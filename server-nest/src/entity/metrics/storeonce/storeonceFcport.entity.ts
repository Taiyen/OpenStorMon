import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const StoreonceFcport = createSchema({
  schema: 'metrics',
  name: 'metrics_storeonce_fcport',
  override: defaultStorageDefinition,
  columns: {
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 15] },
});
