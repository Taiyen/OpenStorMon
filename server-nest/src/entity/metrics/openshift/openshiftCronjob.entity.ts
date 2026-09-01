import { createSchema } from '../CustomSchema';
import { KubernetesCronjobSchema } from '../kubernetes/kubernetesCronjob.entity';

export const OpenshiftCronjob = createSchema({
  ...KubernetesCronjobSchema,
  name: 'metrics_openshift_cronjob',
});
