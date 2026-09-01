import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const HnasFs = createSchema({
  schema: 'metrics',
  name: 'metrics_hnas_fs',
  override: defaultStorageDefinition,
  columns: {
    ops_rate: {},
    read: {},
    write: {},
    data_rate: {},
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 20] },
});
