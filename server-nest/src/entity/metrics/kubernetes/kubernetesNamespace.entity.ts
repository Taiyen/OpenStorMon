import { createSchema, CreateSchemaInput } from '../CustomSchema';

export const KubernetesNamespaceSchema: CreateSchemaInput = {
  schema: 'metrics',
  name: 'metrics_kubernetes_namespace',
  override: { withoutMinValues: true },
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
};

export const KubernetesNamespace = createSchema(KubernetesNamespaceSchema);
