import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DdnintelliflashSfa = createSchema({
  schema: 'metrics',
  name: 'metrics_ddnintelliflash_sfa',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
    read_io_b: {},
    write_io_b: {},
    io_rate_b: {},
    read_b: {},
    write_b: {},
    data_rate_b: {},
    resp_t_b: {},
    resp_t_r_b: {},
    resp_t_w_b: {},
    block_size: {},
    block_size_r: {},
    block_size_w: {},
  },
  tmpColumns: { avg: [0, 15] },
});
