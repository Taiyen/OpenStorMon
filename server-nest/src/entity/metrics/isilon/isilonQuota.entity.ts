import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const IsilonQuota = createSchema({
  schema: 'metrics',
  name: 'metrics_isilon_quota',
  override: defaultStorageDefinition,
  columns: {
    physical_capacity_used: {},
    logical_capacity_used: {},
    advisory_quota: {},
    soft_quota: {},
    hard_quota: {},
    hard_physical_capacity_used_percent: {},
    hard_logical_capacity_used_percent: {},
    soft_physical_capacity_used_percent: {},
    soft_logical_capacity_used_percent: {},
    advisory_physical_capacity_used_percent: {},
    advisory_logical_capacity_used_percent: {},
    efficiency_ratio: {},
    data_reduction_ratio: {},
  },
  tmpColumns: { avg: [0, 11], max: [12, 13], sum: [14, 15] },

});
