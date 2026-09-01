import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const OceanstorVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_oceanstor_volume',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
    resp_t: {},
    resp_t_r: {},
    resp_t_w: {},
    r_cache_hit: {},
    w_cache_hit: {},
    queue_length: {},
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
    block_size: {},
    block_size_r: {},
    block_size_w: {},
  },
  tmpColumns: { avg: [0, 11] },
});
