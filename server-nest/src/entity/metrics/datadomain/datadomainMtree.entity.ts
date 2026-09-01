import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DatadomainMtree = createSchema({
  schema: 'metrics',
  name: 'metrics_datadomain_mtree',
  override: defaultStorageDefinition,
  columns: {
    read: {},
    write: {},
    data_rate: {},
    metadata_capacity_total: {},
    original_capacity_total: {},
    gcomp_capacity_total: {},
    lcomp_capacity_total: {},
    capacity_total: {},
    global_comp_factor: {},
    local_comp_factor: {},
    total_comp_factor: {},
  },
  tmpColumns: { avg: [0, 7] },
});
