import { createSchema, CreateSchemaInput } from '../CustomSchema';

export const KubernetesJobSchema: CreateSchemaInput = {
  schema: 'metrics',
  name: 'metrics_kubernetes_job',
  override: { withoutMinValues: true },
  columns: {
    cpu: {},
    memory: {},
  },
  tmpColumns: { avg: [0, 7] },
};

export const KubernetesJob = createSchema(KubernetesJobSchema);
