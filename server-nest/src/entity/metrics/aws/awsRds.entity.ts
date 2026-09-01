import { createSchema } from '../CustomSchema';

export const AwsRds = createSchema({
  schema: 'metrics',
  name: 'metrics_aws_rds',
  override: { withoutMinValues: true },
  columns: {
    'CPUUtilization': {},
    'BurstBalance': {},
    'DatabaseConnections': {},
    'DiskQueueDepth': {},
    'FreeableMemory': {},
    'FreeStorageSpace': {},
    'NetworkReceiveThroughput': {},
    'NetworkTransmitThroughput': {},
    'ReadIOPS': {},
    'ReadLatency': {},
    'ReadThroughput': {},
    'WriteIOPS': {},
    'WriteLatency': {},
    'WriteThroughput': {},
  },
  tmpColumns: { avg: [0, 7] },
});
