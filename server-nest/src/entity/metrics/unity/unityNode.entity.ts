import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const unityNode = createSchema({
  schema: 'metrics',
  name: 'metrics_unity_node',
  override: defaultStorageDefinition,
  columns: {
    nfs_write: {},
    nfs_read_ops: {},
    nfs_write_ops: {},
    cifs_write_ops: {},
    cifs_write: {},
    nfs_read: {},
    cifs_read: {},
    write: {},
    read: {},
    cpu_system: { automaticMax: true },
    r_cache_hit_sec: {},
    w_cache_hit_sec: {},
    r_cache_miss_sec: {},
    w_cache_miss_sec: {},
    cifs_read_ops: {},
  },
  tmpColumns: { avg: [1, 15] },
});
