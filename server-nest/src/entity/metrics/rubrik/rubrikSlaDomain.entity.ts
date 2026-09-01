import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const RubrikSlaDomain = createSchema({
  schema: 'metrics',
  name: 'metrics_rubrik_sla_domain',
  override: defaultStorageDefinition,
  columns: {
    capacity_used: {},
  },
  tmpColumns: { avg: [0, 7] },
});
