import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const VspgNode = createSchema({
  schema: 'metrics',
  name: 'metrics_vspg_node',
  override: defaultStorageDefinition,
  columns: {
    temperature: {},
  },
  tmpColumns: { avg: [0, 15] },
});
