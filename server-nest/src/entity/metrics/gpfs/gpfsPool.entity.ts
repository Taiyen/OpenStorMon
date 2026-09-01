import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const gpfsPool = createSchema({
  schema: 'metrics',
  name: 'metrics_gpfs_pool',
  override: defaultStorageDefinition,
  columns: {
    capacity_free: {},
    capacity_total: {},
    capacity_used: {},
    capacity_used_percent: {},
    data_rate: { automaticMax: true },
    io_rate: { automaticMax: true },
    metadata_capacity_free: {},
    metadata_capacity_total: {},
    metadata_capacity_used: {},
    read: { automaticMax: true },
    read_io: { automaticMax: true },
    resp_t: { automaticMax: true },
    resp_t_r: { automaticMax: true },
    resp_t_w: { automaticMax: true },
    wait_read: {},
    wait_write: {},
    write: { automaticMax: true },
    write_io: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 15] },
});
