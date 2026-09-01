import { createSchema } from '../CustomSchema';
import { KubernetesReplicasetSchema } from '../kubernetes/kubernetesReplicaset.entity';

export const OpenshiftReplicaset = createSchema({
  ...KubernetesReplicasetSchema,
  name: 'metrics_openshift_replicaset',
});
