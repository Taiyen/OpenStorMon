import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const VmaxFedirector = createSchema({
  schema: 'metrics',
  name: 'metrics_vmax_fedirector',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    read_io: {},
    write_io: {},
    data_rate: {},
    resp_t: {},
    resp_t_r: {},
    resp_t_w: {},
    cache_hit: {},
    r_cache_hit: {},
    w_cache_hit: {},
    cpu_busy: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 15] },
});
