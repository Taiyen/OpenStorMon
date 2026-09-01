import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const unityVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_unity_volume',
  override: defaultStorageDefinition,
  columns: {
    data_rate: {},
    read: {},
    read_io: {},
    io_rate: {},
    write: {},
    write_io: {},
    block_size: {},
    block_size_r: {},
    block_size_w: {},
    resp_t: {},
    capacity_used: {},
    capacity_total: {},
    capacity_free: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 11] },
});
