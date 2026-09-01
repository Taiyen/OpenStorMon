import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const StoreonceDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_storeonce_device',
  override: defaultStorageDefinition,
  columns: {
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 15] },
});
