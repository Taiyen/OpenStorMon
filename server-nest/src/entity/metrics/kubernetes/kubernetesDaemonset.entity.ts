import { createSchema, CreateSchemaInput } from '../CustomSchema';

export const KubernetesDaemonsetSchema: CreateSchemaInput = {
  schema: 'metrics',
  name: 'metrics_kubernetes_daemonset',
  override: {
    withoutMinValues: true,
  },
  columns: {
    cpu: {},
    memory: {},
  },
  tmpColumns: { avg: [0, 7] },
};

export const KubernetesDaemonset = createSchema(KubernetesDaemonsetSchema);
