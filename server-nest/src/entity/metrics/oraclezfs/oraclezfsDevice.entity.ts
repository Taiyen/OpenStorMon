import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const OraclezfsDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_oraclezfs_device',
  override: defaultStorageDefinition,
  columns: {
    io_rate: { automaticMax: true },
    data_rate: { automaticMax: true },
    resp_t: { automaticMax: true },
    capacity_total: {},
    capacity_free: {},
    capacity_used: {},
    snapshot_capacity_used: {},
    replication_capacity_used: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 15] },
});
