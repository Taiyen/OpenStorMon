import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const truenascaleVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_truenascale_volume',
  override: defaultStorageDefinition,
  columns: {
    capacity_free: {},
    capacity_total: {},
    capacity_used: {},
    capacity_used_percent: {},
    compression_ratio: {},
    compression_saving: {},
    snapshot_capacity_used: {},
  },
  tmpColumns: { avg: [0, 15] },
});
