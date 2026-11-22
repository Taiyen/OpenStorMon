import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const F5loadbalancerCpucore = createSchema({
  schema: 'metrics',
  name: 'metrics_f5loadbalancer_cpucore',
  override: defaultLANDefinition,
  columns: {
    cpu_usage: {},
    cpu_user: {},
    cpu_system: {},
    cpu_idle: {},
  },
  tmpColumns: { avg: [0, 9] },
});
