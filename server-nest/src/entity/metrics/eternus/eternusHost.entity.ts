import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const EternusHost = createSchema({
  schema: 'metrics',
  name: 'metrics_eternus_host',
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
    block_size: {},
    block_size_r: {},
    block_size_w: {},
  },
  tmpColumns: { avg: [0, 11] },
});
