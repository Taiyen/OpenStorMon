import { createSchema, CreateSchemaInput } from '../CustomSchema';

export const KubernetesNodeSchema: CreateSchemaInput = {
  schema: 'metrics',
  name: 'metrics_kubernetes_node',
  override: {
    withoutMinValues: true,
  },
  columns: {
    cpu_usage: {},
    cpu: {},
    cpu_allocatable: {},
    cpu_capacity: {},
    memory_usage: {},
    memory: {},
    memory_allocatable: {},
    memory_capacity: {},
    pods: {},
    pods_allocatable: {},
    pods_capacity: {},
    container_fs_writes: {},
    container_fs_reads: {},
    container_fs_writes_bytes: {},
    container_fs_reads_bytes: {},
    container_fs_write_latency: {},
    container_fs_read_latency: {},
    container_network_receive_bytes: {},
    container_network_transmit_bytes: {},
    container_network_receive_packets: {},
    container_network_transmit_packets: {},
    container_fs_usage_bytes: {},
    ephemeral_storage_capacity: {},
    ephemeral_storage_capacity_usage: {},
  },
  tmpColumns: { avg: [2, 7] },
};

export const KubernetesNode = createSchema(KubernetesNodeSchema);
