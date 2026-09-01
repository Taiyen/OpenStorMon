import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DatadomainTier = createSchema({
  schema: 'metrics',
  name: 'metrics_datadomain_tier',
  override: defaultStorageDefinition,
  columns: {
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    data_reduction_percent: {},
    total_comp_factor: {},
    capacity_used_percent: {},
    pre_compression_capacity_used: {},
  },
  tmpColumns: { avg: [0, 15] },
});
