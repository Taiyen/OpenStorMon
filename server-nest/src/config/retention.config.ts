// in months
export const retentionConfig = {
  '1m': +process.env['RETENTION_1M'] || 1,
  '5m': +process.env['RETENTION_5M'] || 3,
  '20m': +process.env['RETENTION_20M'] || 3,
  '1h': +process.env['RETENTION_1H'] || 6,
  '6h': +process.env['RETENTION_6H'] || 12,
  '1d': +process.env['RETENTION_1D'] || 36,
};