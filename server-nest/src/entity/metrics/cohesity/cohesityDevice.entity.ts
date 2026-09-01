import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const CohesityDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_cohesity_device',
  override: defaultStorageDefinition,
  columns: {
    read_io: { automaticMax: true },
    write_io: { automaticMax: true },
    io_rate: { automaticMax: true },
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
    resp_t: { automaticMax: true },
    resp_t_r: { automaticMax: true },
    resp_t_w: { automaticMax: true },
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
  tmpColumns: { avg: [0, 15] },
});
