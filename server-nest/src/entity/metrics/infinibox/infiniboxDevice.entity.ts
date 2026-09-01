import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const InfiniboxDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_infinibox_device',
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
    virtual_capacity_total: {},
    virtual_capacity_used: {},
    virtual_capacity_free: {},
    capacity_used_percent: {},
    r_cache_hit: {},
  },
  tmpColumns: { avg: [0, 15] },
});
