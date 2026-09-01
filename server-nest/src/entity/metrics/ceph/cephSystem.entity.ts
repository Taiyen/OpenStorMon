import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const CephSystem = createSchema({
  schema: 'metrics',
  name: 'metrics_ceph_system',
  override: defaultStorageDefinition,
  columns: {
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 7] },
});
