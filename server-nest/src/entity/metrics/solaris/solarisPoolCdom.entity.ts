import { createSchema } from '../CustomSchema';

export const SolarisPoolCdom = createSchema({
  schema: 'metrics',
  name: 'metrics_solaris_pool_cdom',
  columns: {
    size: {},
    used: {},
    load: {},
  },
  tmpColumns: { avg: [0, 7] },
});
