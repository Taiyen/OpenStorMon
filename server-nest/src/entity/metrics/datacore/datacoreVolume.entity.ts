import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DatacoreVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_datacore_volume',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
    resp_t_r: {},
    resp_t_w: {},
    resp_t: {},
    r_cache_hit: {},
    w_cache_hit: {},
    block_size_r: {},
    block_size_w: {},
    block_size: {},
    capacity_total: {},
    capacity_used: {},
    capacity_used_percent: {},
    capacity_free: {},
  },
  tmpColumns: { avg: [0, 7] },
});
