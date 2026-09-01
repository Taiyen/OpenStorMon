import { createSchema, CreateSchemaInput } from '../CustomSchema';

export const KubernetesPodSchema: CreateSchemaInput = {
  schema: 'metrics',
  name: 'metrics_kubernetes_pod',
  override: { withoutMinValues: true },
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
};

export const KubernetesPod = createSchema(KubernetesPodSchema);
