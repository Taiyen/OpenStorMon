import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const OraclezfsVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_oraclezfs_volume',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    data_rate: {},
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    snapshot_capacity_used: {},
    capacity_data: {},
    fc_data_rate: {},
    fc_ops_rate: {},
  },
  tmpColumns: { avg: [1, 11] },
});
