import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const InfiniboxHost = createSchema({
  schema: 'metrics',
  name: 'metrics_infinibox_host',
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
  },
  tmpColumns: { avg: [0, 7] },
});
