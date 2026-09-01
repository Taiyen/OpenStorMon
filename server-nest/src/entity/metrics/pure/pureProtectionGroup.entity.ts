import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const PureProtectionGroup = createSchema({
  schema: 'metrics',
  name: 'metrics_pure_protection_group',
  override: defaultStorageDefinition,
  columns: {
    data_rate: {},
  },
  tmpColumns: { avg: [0, 15] },
});
