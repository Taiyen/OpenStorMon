import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const SwizflashSystem = createSchema({
  schema: 'metrics',
  name: 'metrics_swizflash_system',
  override: defaultStorageDefinition,
  columns: {
    io_rate_b: {},
    read_io_b: {},
    write_io_b: {},
    data_rate_b: {},
    read_b: {},
    write_b: {},
    resp_t_b: {},
    resp_t_r_b: {},
    resp_t_w_b: {},
    cpu_system: {},
    cpu_compress: {},
  },
  tmpColumns: { avg: [0, 15] },
});
