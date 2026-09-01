import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const EternusVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_eternus_volume',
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
    w_cache_hit: {},
    r_cache_hit: {},
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    block_size: {},
    block_size_r: {},
    block_size_w: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 11] },
});
