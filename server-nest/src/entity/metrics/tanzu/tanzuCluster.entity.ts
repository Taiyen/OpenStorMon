import { createSchema } from '../CustomSchema';
import { KubernetesClusterSchema } from '../kubernetes/kubernetesCluster.entity';

export const TanzuCluster = createSchema({
  ...KubernetesClusterSchema,
  name: 'metrics_tanzu_cluster',
});
