import { createSchema } from '../CustomSchema';
import { KubernetesCronjobSchema } from '../kubernetes/kubernetesCronjob.entity';

export const TanzuCronjob = createSchema({
  ...KubernetesCronjobSchema,
  name: 'metrics_tanzu_cronjob',
});
