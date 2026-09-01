import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const EternusDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_eternus_drive',
  override: defaultStorageDefinition,
  columns: {
    cpu_busy: {},
  },
  tmpColumns: { avg: [0, 7] },
});
