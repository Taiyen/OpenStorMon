import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const PurebladeBucket = createSchema({
  schema: 'metrics',
  name: 'metrics_pureblade_bucket',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
    resp_t: {},
    resp_t_r: {},
    resp_t_w: {},
    capacity_used: {},
    capacity_free: {},
    capacity_total: {},
    physical_capacity_used: {},
    virtual_capacity_used: {},
    snapshot_capacity_used: {},
    data_reduction_ratio: {},
  },
  tmpColumns: { avg: [4, 10] },
});
