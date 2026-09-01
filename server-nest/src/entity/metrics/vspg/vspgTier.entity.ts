import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const VspgTier = createSchema({
  schema: 'metrics',
  name: 'metrics_vspg_tier',
  override: defaultStorageDefinition,
  columns: {
    physical_capacity_total: {},
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
    raw_capacity_used: {},
    spare_capacity_total: {},
    raw_capacity_total: {},
    raw_data_capacity_used: {},
    raw_capacity_free: {},
  },
  tmpColumns: { avg: [0, 15] },
});
