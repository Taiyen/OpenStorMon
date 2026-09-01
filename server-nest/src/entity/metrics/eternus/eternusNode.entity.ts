import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const EternusNode = createSchema({
  schema: 'metrics',
  name: 'metrics_eternus_node',
  override: defaultStorageDefinition,
  columns: {
    cpu_busy: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 7] },
});
