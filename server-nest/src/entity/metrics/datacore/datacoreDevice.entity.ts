import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DatacoreDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_datacore_device',
  override: defaultStorageDefinition,
  columns: {
    read_io: { automaticMax: true },
    write_io: { automaticMax: true },
    io_rate: { automaticMax: true },
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
    resp_t: { automaticMax: true },
    resp_t_r: { automaticMax: true },
    resp_t_w: { automaticMax: true },
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 7] },
});
