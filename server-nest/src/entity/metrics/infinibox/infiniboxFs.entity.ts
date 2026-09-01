import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const InfiniboxFs = createSchema({
  schema: 'metrics',
  name: 'metrics_infinibox_fs',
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
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
    capacity_allocated: {},
    r_cache_hit: {},
  },
  tmpColumns: { avg: [0, 7] },
});
