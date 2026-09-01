import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const PowerstoreFcport = createSchema({
  schema: 'metrics',
  name: 'metrics_powerstore_fcport',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    un_read_io: {},
    un_write_io: {},
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
    resp_t: {},
    resp_t_r: {},
    resp_t_w: {},
    loss_sig: {},
    loss_sync: {},
    link_fail: {},
    crc: {},
  },
  tmpColumns: { avg: [0, 15] },
});
