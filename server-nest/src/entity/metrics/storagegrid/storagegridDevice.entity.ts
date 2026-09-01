import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const StoragegridDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_storagegrid_device',
  override: defaultStorageDefinition,
  columns: {
    capacity_free: {},
    capacity_used: {},
    capacity_used_percent: {},
    capacity_total: {},
  },
  tmpColumns: { avg: [0, 35] },
});
