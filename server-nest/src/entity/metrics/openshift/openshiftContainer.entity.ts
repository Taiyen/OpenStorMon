import { createSchema } from '../CustomSchema';

export const OpenshiftContainer = createSchema({
  schema: 'metrics',
  name: 'metrics_openshift_container',
  override: {
    withoutMinValues: true,
  },
  columns: {
    cpu: {},
    cpu_request: {},
    cpu_limit: {},
    memory: {},
    memory_request: {},
    memory_limit: {},
    container_fs_writes: {},
    container_fs_reads: {},
    container_fs_writes_bytes: {},
    container_fs_reads_bytes: {},
    container_fs_write_latency: {},
    container_fs_read_latency: {},
    container_fs_usage_bytes: {},
  },
  tmpColumns: { avg: [0, 7] },
});
