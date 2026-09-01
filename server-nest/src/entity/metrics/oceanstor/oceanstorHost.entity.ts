import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const OceanstorHost = createSchema({
  schema: 'metrics',
  name: 'metrics_oceanstor_host',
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
    block_size: {},
    block_size_r: {},
    block_size_w: {},
  },
  tmpColumns: { avg: [0, 7] },
});
