import { createSchema, CreateSchemaInput } from '../CustomSchema';

export const KubernetesReplicasetSchema: CreateSchemaInput = {
  schema: 'metrics',
  name: 'metrics_kubernetes_replicaset',
  override: { withoutMinValues: true },
  columns: {
    cpu: {},
    memory: {},
  },
  tmpColumns: { avg: [0, 7] },
};

export const KubernetesReplicaset = createSchema(KubernetesReplicasetSchema);
