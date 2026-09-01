import { registerAs } from '@nestjs/config';

export default registerAs('bucket', () => {
  return {
    bucketing_interval: 24,
    metrics_retention: 1,
    bucket_5m_retention: 1,
    bucket_1h_retention: 3,
    bucket_6h_retention: 6,
    bucket_1d_retention: 12,
  };
});
