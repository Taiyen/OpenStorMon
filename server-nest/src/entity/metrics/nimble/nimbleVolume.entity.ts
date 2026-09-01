import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const NimbleVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_nimble_volume',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    read: {},
    write_io: {},
    write: {},
    data_rate: {},
    io_rate: {},
    r_cache_hit: {},
    r_ssd_hit: {},
    resp_t_r: {},
    resp_t_w: {},
    resp_t: {},
    block_size_r: {},
    block_size_w: {},
    block_size: {},
    capacity_total: {},
  },
  tmpColumns: { avg: [0, 11] },
});
