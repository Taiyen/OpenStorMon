import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const HnasDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_hnas_drive',
  override: defaultStorageDefinition,
  columns: {
    capacity_total: {},
  },
  tmpColumns: { avg: [0, 20] },
});
