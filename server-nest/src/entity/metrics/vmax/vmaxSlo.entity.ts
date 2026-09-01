import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const VmaxSlo = createSchema({
  schema: 'metrics',
  name: 'metrics_vmax_slo',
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
    capacity_total: {},
    cache_hit: {},
    r_cache_hit: {},
    w_cache_hit: {},
  },
  tmpColumns: { avg: [0, 7] },
});
