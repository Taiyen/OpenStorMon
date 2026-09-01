import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const truenasPool = createSchema({
  schema: 'metrics',
  name: 'metrics_truenas_pool',
  override: defaultStorageDefinition,
  columns: {
    block_size_b: {},
    block_size_r_b: {},
    block_size_w_b: {},
    capacity_free: {},
    capacity_total: {},
    capacity_used: {},
    capacity_used_percent: {},
    data_rate_b: {},
    disk_busy_b: {},
    disk_queue_b: {},
    io_rate_b: {},
    read_b: {},
    read_io_b: {},
    resp_t_b: {},
    resp_t_r_b: {},
    resp_t_w_b: {},
    write_b: {},
    write_io_b: {},
  },
  tmpColumns: { avg: [3, 15] },
});
