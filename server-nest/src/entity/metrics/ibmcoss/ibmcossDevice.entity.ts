import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const IbmcossDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_ibmcoss_device',
  override: defaultStorageDefinition,
  columns: {
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 15] },
});
