import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const OceanstorpacificnasPool = createSchema({
  schema: 'metrics',
  name: 'metrics_oceanstorpacificnas_pool',
  override: defaultStorageDefinition,
  columns: {
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
    compression_saving: {},
    dedupe_saving: {},
    reduction_involved_capacity_total: {},
    data_reduction_ratio: {},
  },
  tmpColumns: { avg: [0, 15] },
});
