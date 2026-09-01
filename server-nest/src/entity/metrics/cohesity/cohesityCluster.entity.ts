import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const CohesityCluster = createSchema({
  schema: 'metrics',
  name: 'metrics_cohesity_cluster',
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
    capacity_total: {},
    capacity_used: {},
    capacity_used_percent: {},
    capacity_free: {},
    capacity_data_in: {},
    capacity_data_written: {},
    capacity_data_reduction: {},
    capacity_logical_usage: {},
    capacity_storage_consumed: {},
  },
  tmpColumns: { avg: [0, 7] },
});
