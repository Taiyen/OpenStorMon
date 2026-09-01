import { createSchema } from '../CustomSchema';

export const OpenshiftCluster = createSchema({
  schema: 'metrics',
  name: 'metrics_openshift_cluster',
  override: {
    withoutMinValues: true,
  },
  columns: {
    events: { metricType: 'max' },
  },
  tmpColumns: { avg: [0, 7] },
});
