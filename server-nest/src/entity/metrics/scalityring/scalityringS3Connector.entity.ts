import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const ScalityringS3Connector = createSchema({
  schema: 'metrics',
  name: 'metrics_scalityring_s3_connector',
  override: defaultStorageDefinition,
  columns: {
    get_request_rate: {},
    post_request_rate: {},
    unknown_request_rate: {},
    request_rate: {},
    read: {},
    write: {},
    data_rate: {},
    get_resp_t: {},
    post_resp_t: {},
    unknown_resp_t: {},
    resp_t: {},
    s3_ttfb: {},
    s3_ttfb_ro: {},
    request_error_rate: {},
    error_code_4xx: {},
    error_code_5xx: {},
  },
  tmpColumns: { avg: [0, 10] },
});
