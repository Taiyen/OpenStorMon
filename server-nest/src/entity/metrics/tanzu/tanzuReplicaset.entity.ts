import { createSchema } from '../CustomSchema';
import { KubernetesReplicasetSchema } from '../kubernetes/kubernetesReplicaset.entity';

export const TanzuReplicaset = createSchema({
  ...KubernetesReplicasetSchema,
  name: 'metrics_tanzu_replicaset',
});
