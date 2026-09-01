import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const InfiniboxIscsiport = createSchema({
  schema: 'metrics',
  name: 'metrics_infinibox_iscsiport',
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
