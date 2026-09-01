import { createSchema } from '../CustomSchema';
import { KubernetesNamespaceSchema } from '../kubernetes/kubernetesNamespace.entity';

export const TanzuNamespace = createSchema({
  ...KubernetesNamespaceSchema,
  name: 'metrics_tanzu_namespace',
});
