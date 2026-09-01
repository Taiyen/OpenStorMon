import { createSchema } from '../CustomSchema';
import { KubernetesContainerSchema } from '../kubernetes/kubernetesContainer.entity';

export const TanzuContainer = createSchema({
  ...KubernetesContainerSchema,
  name: 'metrics_tanzu_container',
});
