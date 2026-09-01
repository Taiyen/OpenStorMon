import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const truenasIscsi = createSchema({
  schema: 'metrics',
  name: 'metrics_truenas_iscsi',
  override: defaultStorageDefinition,
  columns: {
    block_size: {},
    block_size_r: {},
    block_size_w: {},
    data_rate: { automaticMax: true },
    io_rate: {},
    read: { automaticMax: true },
    read_io: {},
    resp_t: {},
    resp_t_r: {},
    resp_t_w: {},
    write: { automaticMax: true },
    write_io: {},
  },
  tmpColumns: { avg: [0, 15] },
});
