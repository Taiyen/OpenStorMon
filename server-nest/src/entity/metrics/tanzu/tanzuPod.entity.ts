import { createSchema } from '../CustomSchema';
import { KubernetesPodSchema } from '../kubernetes/kubernetesPod.entity';

export const TanzuPod = createSchema({
  ...KubernetesPodSchema,
  name: 'metrics_tanzu_pod',
});
