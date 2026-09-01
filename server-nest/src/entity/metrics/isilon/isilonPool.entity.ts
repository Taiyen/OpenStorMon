import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const IsilonPool = createSchema({
  schema: 'metrics',
  name: 'metrics_isilon_pool',
  override: defaultStorageDefinition,
  columns: {
    data_rate: { automaticMax: true },
    read: { automaticMax: true },
    write: { automaticMax: true },
    nfs_ops_rate: {},
    nfs4_ops_rate: {},
    smb1_ops_rate: {},
    smb2_ops_rate: {},
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
    spare_capacity_total: {},
  },
  tmpColumns: { avg: [1, 15] },
});
