import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const IsilonDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_isilon_device',
  override: defaultStorageDefinition,
  columns: {
    data_rate: { automaticMax: true },
    read: { automaticMax: true },
    write: { automaticMax: true },
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 15] },
});
