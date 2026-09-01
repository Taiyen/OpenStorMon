import { createSchema, CreateSchemaInput } from '../CustomSchema';

export const KubernetesDeploymentSchema: CreateSchemaInput = {
  schema: 'metrics',
  name: 'metrics_kubernetes_deployment',
  override: { withoutMinValues: true },
  columns: {
    cpu: {},
    memory: {},
  },
  tmpColumns: { avg: [0, 7] },
};

export const KubernetesDeployment = createSchema(KubernetesDeploymentSchema);
