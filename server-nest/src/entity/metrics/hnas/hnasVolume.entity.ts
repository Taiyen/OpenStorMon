import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const HnasVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_hnas_volume',
  override: defaultStorageDefinition,
  columns: {
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 20] },
});
