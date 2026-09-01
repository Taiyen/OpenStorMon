import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const _3parPort = createSchema({
  schema: 'metrics',
  name: 'metrics_3par_port',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
    resp_t: {},
    resp_t_w: {},
    resp_t_r: {},
  },
  tmpColumns: { avg: [0, 15] },
});
