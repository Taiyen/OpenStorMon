import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const VspgDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_vspg_device',
  override: defaultStorageDefinition,
  columns: {
    read_io: { automaticMax: true },
    write_io: { automaticMax: true },
    io_rate: { automaticMax: true },
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
    resp_t_r: { automaticMax: true },
    resp_t_w: { automaticMax: true },
    resp_t: { automaticMax: true },
    w_cache_hit: {},
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    block_size: {},
    block_size_r: {},
    block_size_w: {},
    virtual_capacity_total: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 21] },
});
