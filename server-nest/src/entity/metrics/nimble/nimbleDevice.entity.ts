import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const NimbleDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_nimble_device',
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
    r_cache_hit: {},
    ssd_hit: {},
    capacity_total: {},
    capacity_used: {},
    capacity_used_percent: {},
    capacity_free: {},
  },
  tmpColumns: { avg: [0, 15] },
});
