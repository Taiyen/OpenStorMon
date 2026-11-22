import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const truenascaleFilesystem = createSchema({
  schema: 'metrics',
  name: 'metrics_truenascale_filesystem',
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
