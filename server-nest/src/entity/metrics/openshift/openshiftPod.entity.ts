import { createSchema } from '../CustomSchema';

export const OpenshiftPod = createSchema({
  schema: 'metrics',
  name: 'metrics_openshift_pod',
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
    container_network_receive_bytes: {},
    container_network_transmit_bytes: {},
    container_fs_writes: {},
    container_fs_reads: {},
    container_fs_writes_bytes: {},
    container_fs_reads_bytes: {},
    container_processes: {},
  },
  tmpColumns: { avg: [0, 7] },
});
