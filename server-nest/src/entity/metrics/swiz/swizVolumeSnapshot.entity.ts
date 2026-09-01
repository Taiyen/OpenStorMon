import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const SwizVolumeSnapshot = createSchema({
  schema: 'metrics',
  name: 'metrics_swiz_volume_snapshot',
  override: defaultStorageDefinition,
  columns: {
    snapshot_capacity_used: {},
  },
  tmpColumns: { avg: [0, 7] },
});
