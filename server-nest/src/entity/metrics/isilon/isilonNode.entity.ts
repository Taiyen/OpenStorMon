import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const IsilonNode = createSchema({
  schema: 'metrics',
  name: 'metrics_isilon_node',
  override: defaultStorageDefinition,
  columns: {
    data_rate: {},
    read: {},
    write: {},
    nfs_ops_rate: {},
    nfs4_ops_rate: {},
    smb1_ops_rate: {},
    smb2_ops_rate: {},
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 15] },
});
