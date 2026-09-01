import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const EseriesVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_eseries_volume',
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
    block_size: {},
    block_size_r: {},
    block_size_w: {},
    r_cache_usage: {},
    w_cache_usage: {},
    r_cache_hit: {},
    w_cache_hit: {},
    capacity_total: {},
  },
  tmpColumns: { avg: [0, 11] },
});
