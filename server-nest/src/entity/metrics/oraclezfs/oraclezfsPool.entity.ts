import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const OraclezfsPool = createSchema({
  schema: 'metrics',
  name: 'metrics_oraclezfs_pool',
  override: defaultStorageDefinition,
  columns: {
    io_rate: { automaticMax: true },
    data_rate: { automaticMax: true },
    capacity_free: {},
    capacity_used: {},
    capacity_used_data: {},
    snapshot_capacity_used: {},
    replication_capacity_used: {},
    capacity_used_percent: {},
    capacity_available: {},
    virtual_capacity_total: {},
    capacity_oversubs_percent: {},
    capacity_oversubscr: {},
    nfs3_data_rate: {},
    nfs4_data_rate: {},
    smb2_data_rate: {},
    smb3_data_rate: {},
    fc_data_rate: {},
    fc_ops_rate: {},
    capacity_total: {},
  },
  tmpColumns: { avg: [2, 15] },
});
