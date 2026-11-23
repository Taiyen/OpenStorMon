import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const truenascaleDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_truenascale_drive',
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
    temperature: {},
    read_error: {},
    write_error: {},
    error_rate: {},
  },
  tmpColumns: { avg: [0, 15] },
});
