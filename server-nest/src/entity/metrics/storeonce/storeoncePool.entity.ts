import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const StoreoncePool = createSchema({
  schema: 'metrics',
  name: 'metrics_storeonce_pool',
  override: defaultStorageDefinition,
  columns: {
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
    read_replication: {},
    write_replication: {},
    housekeep_status: {},
    housekeep_pend_data: {},
    dedupe_ratio: {},
    copy_job_read: {},
    copy_job_write: {},
    data_job_read: {},
    data_job_write: {},
    user_data_store: {},
    disk_size: {},
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 15] },
});
