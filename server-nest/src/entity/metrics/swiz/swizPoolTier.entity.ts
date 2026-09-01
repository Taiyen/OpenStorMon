import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const SwizPoolTier = createSchema({
  schema: 'metrics',
  name: 'metrics_swiz_pool_tier',
  override: defaultStorageDefinition,
  columns: {
    logical_capacity_total: {},
    logical_capacity_free: {},
    logical_capacity_used: {},
    logical_capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 5] },
});
