import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const SwizNode = createSchema({
  schema: 'metrics',
  name: 'metrics_swiz_node',
  override: defaultStorageDefinition,
  columns: {
    cpu_system: { automaticMax: true },
    cpu_compress: {},
  },
  tmpColumns: { avg: [0, 15] },
});
