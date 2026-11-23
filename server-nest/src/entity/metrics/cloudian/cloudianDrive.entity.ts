import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const CloudianDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_cloudian_drive',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    read_io: {},
    write_io: {},
    data_rate: {},
    read: {},
    write: {},
    resp_t: {},
    resp_t_r: {},
    resp_t_w: {},
    disk_busy: {},
    disk_queue: {},
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 23] },
});
