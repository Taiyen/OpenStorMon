import { createSchema } from '../CustomSchema';

export const AwsEc2 = createSchema({
  schema: 'metrics',
  name: 'metrics_aws_ec2',
  override: { withoutMinValues: true },
  columns: {
    'CPUUtilization': {},
    'CpuCount': {},
    'DiskReadBytes': {},
    'DiskWriteBytes': {},
    'DiskWriteOps': {},
    'DiskReadOps': {},
    'NetworkIn': {},
    'NetworkOut': {},
    'CpuCoresUtilization': {},
  },
  tmpColumns: { avg: [1, 7] },
});
