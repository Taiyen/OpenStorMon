import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const SwizVolumeGroup = createSchema({
  schema: 'metrics',
  name: 'metrics_swiz_volume_group',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    read_io: {},
    write_io: {},
    data_rate: {},
    read: {},
    write: {},
    resp_t: {},
    resp_t_r: {},
    resp_t_w: {},
    snapshot_capacity_used: {},
    snapshot_capacity_allocated: {},
  },
  tmpColumns: { avg: [2, 7] },
});
