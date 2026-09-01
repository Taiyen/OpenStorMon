import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const OceanstornasPool = createSchema({
  schema: 'metrics',
  name: 'metrics_oceanstornas_pool',
  override: defaultStorageDefinition,
  columns: {
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 16] },
});
