import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const Ds8kTier = createSchema({
  schema: 'metrics',
  name: 'metrics_ds8k_tier',
  override: { ...defaultStorageDefinition, withoutMinValues: true },
  columns: {
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 5] },
});
