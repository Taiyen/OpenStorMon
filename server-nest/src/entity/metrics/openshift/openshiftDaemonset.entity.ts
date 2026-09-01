import { createSchema } from '../CustomSchema';
import { KubernetesDaemonsetSchema } from '../kubernetes/kubernetesDaemonset.entity';

export const OpenshiftDaemonset = createSchema({
  ...KubernetesDaemonsetSchema,
  name: 'metrics_openshift_daemonset',
});
