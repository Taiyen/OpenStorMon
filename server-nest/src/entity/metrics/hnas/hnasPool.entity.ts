import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const HnasPool = createSchema({
  schema: 'metrics',
  name: 'metrics_hnas_pool',
  override: defaultStorageDefinition,
  columns: {
    ops_rate: {},
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 20] },
});
