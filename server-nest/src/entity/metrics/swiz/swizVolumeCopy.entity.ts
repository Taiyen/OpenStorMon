import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const SwizVolumeCopy = createSchema({
  schema: 'metrics',
  name: 'metrics_swiz_volume_copy',
  override: defaultStorageDefinition,
  columns: {
    capacity_total: {},
    capacity_used: {},
    capacity_used_percent: {},
    capacity_free: {},
    logical_capacity_provisioned: {},
    logical_capacity_total: {},
    logical_capacity_free: {},
    logical_capacity_used: {},
    logical_capacity_used_percent: {},
    logical_capacity_real: {},
    thin_saving_bytes: {},
    logical_capacity_used_before_reduction: {},
  },
  tmpColumns: { avg: [4, 11] },
});
