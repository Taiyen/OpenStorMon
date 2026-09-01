import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DatacorePool = createSchema({
  schema: 'metrics',
  name: 'metrics_datacore_pool',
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
    block_size_r: {},
    block_size_w: {},
    block_size: {},
    capacity_total: {},
    virtual_capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
    capacity_oversubscr: {},
    capacity_oversubscr_percent: {},
  },
  tmpColumns: { avg: [0, 7] },
});
