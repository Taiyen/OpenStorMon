import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DothillPool = createSchema({
  schema: 'metrics',
  name: 'metrics_dothill_pool',
  override: defaultStorageDefinition,
  columns: {
    read_io: { automaticMax: true },
    write_io: { automaticMax: true },
    io_rate: { automaticMax: true },
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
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
  tmpColumns: { avg: [0, 15] },
});
