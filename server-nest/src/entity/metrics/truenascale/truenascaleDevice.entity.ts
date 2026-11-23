import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const truenascaleDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_truenascale_device',
  override: defaultStorageDefinition,
  columns: {
    capacity_free: {},
    capacity_total: {},
    capacity_used: {},
    capacity_used_percent: {},
    data_rate: { automaticMax: true },
    disk_busy: {},
    disk_queue: {},
    io_rate: { automaticMax: true },
    read: { automaticMax: true },
    read_io: { automaticMax: true },
    resp_t: { automaticMax: true },
    resp_t_r: { automaticMax: true },
    resp_t_w: { automaticMax: true },
    write: { automaticMax: true },
    write_io: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 15] },
});
