import { createSchema } from '../CustomSchema';
import { KubernetesStatefulsetSchema } from '../kubernetes/kubernetesStatefulset.entity';

export const OpenshiftStatefulset = createSchema({
  ...KubernetesStatefulsetSchema,
  name: 'metrics_openshift_statefulset',
});
