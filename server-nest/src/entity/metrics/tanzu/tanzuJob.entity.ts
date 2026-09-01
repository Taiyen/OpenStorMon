import { createSchema } from '../CustomSchema';
import { KubernetesJobSchema } from '../kubernetes/kubernetesJob.entity';

export const TanzuJob = createSchema({
  ...KubernetesJobSchema,
  name: 'metrics_tanzu_job',
});
