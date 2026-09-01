import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const InfiniboxPort = createSchema({
  schema: 'metrics',
  name: 'metrics_infinibox_port',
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
  },
  tmpColumns: { avg: [0, 15] },
});
