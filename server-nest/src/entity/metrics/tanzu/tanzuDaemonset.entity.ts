import { createSchema } from '../CustomSchema';
import { KubernetesDaemonsetSchema } from '../kubernetes/kubernetesDaemonset.entity';

export const TanzuDaemonset = createSchema({
  ...KubernetesDaemonsetSchema,
  name: 'metrics_tanzu_daemonset',
});
