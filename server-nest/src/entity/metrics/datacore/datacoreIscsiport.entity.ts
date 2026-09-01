import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DatacoreIscsiport = createSchema({
  schema: 'metrics',
  name: 'metrics_datacore_iscsiport',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
    resp_t_r: {},
    resp_t_w: {},
    resp_t: {},
  },
  tmpColumns: { avg: [0, 7] },
});
