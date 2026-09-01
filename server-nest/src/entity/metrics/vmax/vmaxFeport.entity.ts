import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const VmaxFeport = createSchema({
  schema: 'metrics',
  name: 'metrics_vmax_feport',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    read_io: {},
    write_io: {},
    data_rate: { automaticMax: true },
    read: { automaticMax: true },
    write: { automaticMax: true },
    resp_t: {},
    resp_t_r: {},
    resp_t_w: {},
    cpu_busy: {},
  },
  tmpColumns: { avg: [0, 15] },
});
