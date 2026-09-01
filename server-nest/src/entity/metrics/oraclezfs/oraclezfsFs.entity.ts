import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const OraclezfsFs = createSchema({
  schema: 'metrics',
  name: 'metrics_oraclezfs_fs',
  override: defaultStorageDefinition,
  columns: {
    data_rate: {},
    capacity_used: {},
    capacity_data: {},
    capacity_quota: {},
    snapshot_capacity_used: {},
    nfs3_data_rate: {},
    nfs4_data_rate: {},
    smb2_data_rate: {},
    smb3_data_rate: {},
  },
  tmpColumns: { avg: [0, 7] },
});
