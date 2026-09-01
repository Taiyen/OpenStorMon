import { createSchema } from '../CustomSchema';

export const OpenshiftProject = createSchema({
  schema: 'metrics',
  name: 'metrics_openshift_project',
  override: {
    withoutMinValues: true,
  },
  columns: {
    cpu: {},
    memory: {},
    container_fs_writes: {},
    container_fs_reads: {},
    container_fs_writes_bytes: {},
    container_fs_reads_bytes: {},
    container_network_receive_bytes: {},
    container_network_transmit_bytes: {},
  },
  tmpColumns: { avg: [0, 7] },
});
