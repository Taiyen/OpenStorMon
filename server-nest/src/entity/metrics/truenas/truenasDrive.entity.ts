import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const truenasDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_truenas_drive',
  override: defaultStorageDefinition,
  columns: {
    data_rate: {},
    disk_busy: {},
    disk_queue: {},
    io_rate: {},
    read: {},
    read_io: {},
    resp_t: {},
    resp_t_r: {},
    resp_t_w: {},
    write: {},
    write_io: {},
  },
  tmpColumns: { avg: [0, 15] },
});
