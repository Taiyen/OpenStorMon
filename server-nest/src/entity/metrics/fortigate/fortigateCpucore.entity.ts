import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const FortigateCpucore = createSchema({
  schema: 'metrics',
  name: 'metrics_fortigate_cpucore',
  override: defaultLANDefinition,
  columns: {
    cpu_usage: {},
    cpu_user: {},
    cpu_system: {},
    cpu_idle: {},
    cpu_wait: {},
  },
  tmpColumns: { avg: [0, 9] },
});
