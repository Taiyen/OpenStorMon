import { createSchema } from '../CustomSchema';

export const SolarisPool = createSchema({
  schema: 'metrics',
  name: 'metrics_solaris_pool',
  columns: {
    size: {},
    used: {},
    load: {},
  },
  tmpColumns: { avg: [0, 7] },
});
