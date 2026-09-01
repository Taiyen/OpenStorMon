import { createSchema } from '../CustomSchema';

export const GCloudDatabase = createSchema({
  schema: 'metrics',
  name: 'metrics_gcloud_database',
  columns: {
    cpu_util: {},
    disk_used: {},
    disk_quota: {},
    read_ops: {},
    write_ops: {},
    mem_total: {},
    mem_used: {},
    connections: {},
    received_bytes: {},
    sent_bytes: {},
    innodb_read: {},
    innodb_write: {},
    queries: {},
    questions: {},
    innodb_buffer_free: {},
    innodb_buffer_total: {},
    innodb_data_fsyncs: {},
    innodb_os_fsyncs: {},
    transaction_count: {},
  },
  tmpColumns: { avg: [0, 7] },
});
