import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const CohesityPool = createSchema({
  schema: 'metrics',
  name: 'metrics_cohesity_pool',
  override: defaultStorageDefinition,
  columns: {
    io_rate: { automaticMax: true },
    read_io: { automaticMax: true },
    write_io: { automaticMax: true },
    data_rate: { automaticMax: true },
    write: { automaticMax: true },
    read: { automaticMax: true },
    resp_t: { automaticMax: true },
    resp_t_r: { automaticMax: true },
    resp_t_w: { automaticMax: true },
    capacity_total: {},
    capacity_free: {},
    capacity_used: {},
    capacity_data_in: {},
    capacity_data_written: {},
    capacity_storage_consumed: {},
    capacity_logical_usage: {},
    capacity_data_reduction: {},
  },
  tmpColumns: { avg: [0, 15] },
});
