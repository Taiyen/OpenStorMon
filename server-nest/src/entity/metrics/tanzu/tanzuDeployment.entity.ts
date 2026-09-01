import { createSchema } from '../CustomSchema';
import { KubernetesDeploymentSchema } from '../kubernetes/kubernetesDeployment.entity';

export const TanzuDeployment = createSchema({
  ...KubernetesDeploymentSchema,
  name: 'metrics_tanzu_deployment',
});
