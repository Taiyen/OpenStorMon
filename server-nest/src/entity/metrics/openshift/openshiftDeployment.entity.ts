import { createSchema } from '../CustomSchema';
import { KubernetesDeploymentSchema } from '../kubernetes/kubernetesDeployment.entity';

export const OpenshiftDeployment = createSchema({
  ...KubernetesDeploymentSchema,
  name: 'metrics_openshift_deployment',
});
