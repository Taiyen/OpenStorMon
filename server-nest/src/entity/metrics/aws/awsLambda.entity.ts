import { createSchema } from '../CustomSchema';

export const AwsLambda = createSchema({
  schema: 'metrics',
  name: 'metrics_aws_lambda',
  override: { withoutMinValues: true },
  columns: {
    'Invocations': {},
    'Errors': {},
    'Throttles': {},
    'Duration': {},
    'ConcurrentExecutions': {},
  },
  tmpColumns: { avg: [0, 7] },
});
