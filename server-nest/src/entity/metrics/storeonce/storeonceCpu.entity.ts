import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const StoreonceCpu = createSchema({
  schema: 'metrics',
  name: 'metrics_storeonce_cpu',
  override: defaultStorageDefinition,
  columns: {
    cpu_system: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 3] },
});
