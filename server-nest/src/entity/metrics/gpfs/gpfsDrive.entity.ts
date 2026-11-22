import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const gpfsDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_gpfs_drive',
  override: defaultStorageDefinition,
  columns: {
    capacity_free: {},
    capacity_total: {},
    capacity_used: {},
    capacity_used_percent: {},
    data_rate: {},
    io_rate: {},
    read: {},
    read_io: {},
    resp_t: {},
    resp_t_r: {},
    resp_t_w: {},
    wait_read: {},
    wait_write: {},
    write: {},
    write_io: {},
  },
  tmpColumns: { avg: [1, 15] },
});
