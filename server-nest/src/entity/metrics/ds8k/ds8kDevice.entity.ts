import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const Ds8kDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_ds8k_device',
  override: { ...defaultStorageDefinition, withoutMinValues: true },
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
    block_size: {},
    block_size_r: {},
    block_size_w: {},
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    virtual_capacity_total: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 11] },
});
