import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DatadomainVtlPool = createSchema({
  schema: 'metrics',
  name: 'metrics_datadomain_vtl_pool',
  override: defaultStorageDefinition,
  columns: {
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    total_comp_factor: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 15] },
});
