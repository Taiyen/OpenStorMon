import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const unityPool = createSchema({
  schema: 'metrics',
  name: 'metrics_unity_pool',
  override: defaultStorageDefinition,
  columns: {
    io_rate: { automaticMax: true },
    read: { automaticMax: true },
    write: { automaticMax: true },
    capacity_total: {},
    write_io: { automaticMax: true },
    read_io: { automaticMax: true },
    capacity_used: {},
    capacity_free: {},
    block_size: {},
    block_size_r: {},
    block_size_w: {},
    data_rate: { automaticMax: true },
    resp_t: { automaticMax: true },
    capacity_used_percent: {},
    capacity_oversubscr: {},
    virtual_capacity_total: {},
  },
  tmpColumns: { avg: [0, 15] },
});
