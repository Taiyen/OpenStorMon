import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DothillVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_dothill_volume',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
    r_cache_hit: {},
    w_cache_hit: {},
    r_cache_hit_io: {},
    w_cache_hit_io: {},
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
