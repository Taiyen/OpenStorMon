import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const OceanstorFcoeport = createSchema({
  schema: 'metrics',
  name: 'metrics_oceanstor_fcoeport',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
    resp_t: {},
    resp_t_r: {},
    resp_t_w: {},
    block_size: {},
    block_size_r: {},
    block_size_w: {},
  },
  tmpColumns: { avg: [0, 15] },
});
