import { createSchema } from '../CustomSchema';

export const SolarisLdom = createSchema({
  schema: 'metrics',
  name: 'metrics_solaris_ldom',
  columns: {
    virtual_cpu: {},
    normal_util: {},
    cpu_utilization: {},
    memory_allocated: {},
  },
  tmpColumns: { avg: [0, 7] },
});
