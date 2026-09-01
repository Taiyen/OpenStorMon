import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const StoreonceNas = createSchema({
  schema: 'metrics',
  name: 'metrics_storeonce_nas',
  override: defaultStorageDefinition,
  columns: {
    read: {},
    write: {},
    data_rate: {},
    read_replication: {},
    write_replication: {},
    stream_rate: {},
    dedupe_ratio: {},
    stream_read_replication: {},
    stream_write_replication: {},
    user_capacity_used: {},
    disk_size: {},
  },
  tmpColumns: { avg: [0, 8] },
});
