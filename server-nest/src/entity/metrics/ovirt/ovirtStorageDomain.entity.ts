import { createSchema } from '../CustomSchema';

export const OvirtStorageDomain = createSchema({
  schema: 'metrics',
  name: 'metrics_ovirt_storage_domain',
  columns: {
    used: {},
    total: {},
    capacity_free: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [3, 7] },
});
