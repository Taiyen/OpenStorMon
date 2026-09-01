import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DothillDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_dothill_device',
  override: defaultStorageDefinition,
  columns: {
    io_rate: { automaticMax: true },
    data_rate: { automaticMax: true },
    read_io: { automaticMax: true },
    write_io: { automaticMax: true },
    read: { automaticMax: true },
    write: { automaticMax: true },
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
    block_size: {},
    block_size_r: {},
    block_size_w: {},
    r_cache_hit_io: {},
    w_cache_hit_io: {},
    resp_t: { automaticMax: true },
    resp_t_r: { automaticMax: true },
    resp_t_w: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 15] },
});
