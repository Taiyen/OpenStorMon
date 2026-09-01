import { createSchema } from '../CustomSchema';

export const AwsEbs = createSchema({
  schema: 'metrics',
  name: 'metrics_aws_ebs',
  override: { withoutMinValues: true },
  columns: {
    'VolumeReadBytes': {},
    'VolumeWriteBytes': {},
    'VolumeReadOps': {},
    'VolumeWriteOps': {},
  },
  tmpColumns: { avg: [0, 7] },
});
