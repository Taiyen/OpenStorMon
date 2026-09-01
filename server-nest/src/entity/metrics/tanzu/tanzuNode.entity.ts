import { createSchema } from '../CustomSchema';
import { KubernetesNodeSchema } from '../kubernetes/kubernetesNode.entity';

export const TanzuNode = createSchema({
  ...KubernetesNodeSchema,
  name: 'metrics_tanzu_node',
});
