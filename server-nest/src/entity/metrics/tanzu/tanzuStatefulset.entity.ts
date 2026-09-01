import { createSchema } from '../CustomSchema';
import { KubernetesStatefulsetSchema } from '../kubernetes/kubernetesStatefulset.entity';

export const TanzuStatefulset = createSchema({
  ...KubernetesStatefulsetSchema,
  name: 'metrics_tanzu_statefulset',
});
