import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const PurebladeProtocol = createSchema({
  schema: 'metrics',
  name: 'metrics_pureblade_protocol',
  override: defaultStorageDefinition,
  columns: {
    // NFS
    nfs_read_ops: {},
    nfs_write_ops: {},
    nfs_ops_rate: {},
    nfs_read: {},
    nfs_write: {},
    nfs_data_rate: {},
    nfs_resp_t_r: {},
    nfs_resp_t_w: {},
    nfs_resp_t: {},
    // SMB
    smb_read_ops: {},
    smb_write_ops: {},
    smb_ops_rate: {},
    smb_read: {},
    smb_write: {},
    smb_data_rate: {},
    smb_resp_t_r: {},
    smb_resp_t_w: {},
    smb_resp_t: {},
    // S3
    s3_read_ops: {},
    s3_write_ops: {},
    s3_ops_rate: {},
    s3_resp_t_r: {},
    s3_resp_t_w: {},
    s3_resp_t: {},
  },
  tmpColumns: { avg: [0, 15] },
});
