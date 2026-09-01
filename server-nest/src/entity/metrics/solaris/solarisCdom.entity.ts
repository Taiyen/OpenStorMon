import { createSchema } from '../CustomSchema';

export const SolarisCdom = createSchema({
  schema: 'metrics',
  name: 'metrics_solaris_cdom',
  columns: {
    virtual_cpu: {},
    normal_util: {},
    cpu_utilization: {},
    memory_allocated: {},
  },
  tmpColumns: { avg: [0, 7] },
});
