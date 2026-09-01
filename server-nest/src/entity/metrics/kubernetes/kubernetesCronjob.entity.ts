import { createSchema, CreateSchemaInput } from '../CustomSchema';

export const KubernetesCronjobSchema: CreateSchemaInput = {
  schema: 'metrics',
  name: 'metrics_kubernetes_cronjob',
  override: { withoutMinValues: true },
  columns: {
    cpu: {},
    memory: {},
  },
  tmpColumns: { avg: [0, 7] },
};

export const KubernetesCronjob = createSchema(KubernetesCronjobSchema);
