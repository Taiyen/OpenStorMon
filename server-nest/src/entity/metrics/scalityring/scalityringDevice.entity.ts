import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const ScalityringDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_scalityring_device',
  override: defaultStorageDefinition,
  columns: {
    s3_rx: {},
    s3_tx: {},
    s3_total: {},
    sofs_read: {},
    sofs_write: {},
    sofs_data_rate: {},
    error_rate: {},
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_stored: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 10] },
});
