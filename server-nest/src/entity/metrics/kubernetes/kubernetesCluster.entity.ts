import { createSchema, CreateSchemaInput } from '../CustomSchema';

export const KubernetesClusterSchema: CreateSchemaInput = {
  schema: 'metrics',
  name: 'metrics_kubernetes_cluster',
  override: { withoutMinValues: true },
  columns: {
    events: { metricType: 'max' },
  },
  tmpColumns: { avg: [0, 7] },
};

export const KubernetesCluster = createSchema(KubernetesClusterSchema);
