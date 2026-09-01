import { createSchema } from '../CustomSchema';
import { KubernetesJobSchema } from '../kubernetes/kubernetesJob.entity';

export const OpenshiftJob = createSchema({
  ...KubernetesJobSchema,
  name: 'metrics_openshift_job',
});
