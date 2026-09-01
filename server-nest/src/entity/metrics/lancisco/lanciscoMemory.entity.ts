import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const LanciscoMemory = createSchema({
  schema: 'metrics',
  name: 'metrics_lancisco_memory',
  override: defaultLANDefinition,
  columns: {
    memory_used_percent: {},
  },
  tmpColumns: { avg: [0, 5] },
});
