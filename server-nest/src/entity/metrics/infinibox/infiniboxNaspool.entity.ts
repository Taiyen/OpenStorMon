import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const InfiniboxNaspool = createSchema({
  schema: 'metrics',
  name: 'metrics_infinibox_naspool',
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
  },
  tmpColumns: { avg: [0, 7] },
});
