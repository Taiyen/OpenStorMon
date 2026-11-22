import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const VmaxTdev = createSchema({
  schema: 'metrics',
  name: 'metrics_vmax_tdev',
  override: { ...defaultStorageDefinition, withoutMinValues: true },
  columns: {
    capacity_total: {},
    capacity_allocated: {},
  },
  tmpColumns: { avg: [0, 10], max: [11, 12], sum: [13, 14] },
});
