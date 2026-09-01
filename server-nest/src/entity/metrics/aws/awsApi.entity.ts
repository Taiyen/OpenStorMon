import { createSchema } from '../CustomSchema';

export const AwsApi = createSchema({
  schema: 'metrics',
  name: 'metrics_aws_api',
  override: { withoutMinValues: true },
  columns: {
    'Count': {},
    'Latency': {},
    '5XXError': {},
    '4XXError': {},
    'IntegrationLatency': {},
  },
  tmpColumns: { avg: [0, 7] },
});
