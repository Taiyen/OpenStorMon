import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const CloudianBucket = createSchema({
  schema: 'metrics',
  name: 'metrics_cloudian_bucket',
  override: defaultStorageDefinition,
  columns: {
    capacity_used: {},
    raw_capacity_used: {},
    object_total: {},
    request_rate: {},
    s3_ops_rate: {},
    s3_read_ops: {},
    s3_write_ops: {},
    request_error_rate: {},
    error_code_4xx: {},
    error_code_5xx: {},
    s3_total: {},
    s3_retrieved: {},
    s3_ingested: {},
    s3_resp_t: {},
    s3_resp_t_r: {},
    s3_resp_t_w: {},
  },
  tmpColumns: { avg: [0, 23] },
});
