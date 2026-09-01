import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const SwizChildPoolTier = createSchema({
  schema: 'metrics',
  name: 'metrics_swiz_child_pool_tier',
  override: defaultStorageDefinition,
  columns: {
    logical_capacity_used: {},
  },
  tmpColumns: { avg: [0, 5] },
});
