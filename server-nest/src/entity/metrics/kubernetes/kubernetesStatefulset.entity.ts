import { createSchema, CreateSchemaInput } from '../CustomSchema';

export const KubernetesStatefulsetSchema: CreateSchemaInput = {
  schema: 'metrics',
  name: 'metrics_kubernetes_statefulset',
  override: { withoutMinValues: true },
  columns: {
    cpu: {},
    memory: {},
  },
  tmpColumns: { avg: [0, 7] },
};

export const KubernetesStatefulset = createSchema(KubernetesStatefulsetSchema);
