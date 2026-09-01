import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const CompellentIscsiport = createSchema({
  schema: 'metrics',
  name: 'metrics_compellent_iscsiport',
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
    block_size: {},
    block_size_r: {},
    block_size_w: {},
  },
  tmpColumns: { avg: [0, 15] },
});
