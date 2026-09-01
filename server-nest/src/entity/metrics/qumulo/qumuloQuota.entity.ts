import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const qumuloQuota = createSchema({
  schema: 'metrics',
  name: 'metrics_qumulo_quota',
  override: defaultStorageDefinition,
  columns: {
    capacity_free: {},
    capacity_used: {},
    capacity_used_percent: {},
    quota: {},
  },
  tmpColumns: { avg: [0, 15] },
});
