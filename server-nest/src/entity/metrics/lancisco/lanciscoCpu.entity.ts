import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const LanciscoCpu = createSchema({
  schema: 'metrics',
  name: 'metrics_lancisco_cpu',
  override: defaultLANDefinition,
  columns: {
    cpu_system: {},
  },
  tmpColumns: { avg: [0, 5] },
});
