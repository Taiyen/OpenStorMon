import { createSchema } from '../CustomSchema';

export const XenserverHost = createSchema({
  schema: 'metrics',
  name: 'metrics_xenserver_host',
  override: { withoutMinValues: true },
  columns: {
    cpu_cores: {},
    cpu_utilization_cores: {},
    cpu_utilization_percent: {},
    memory_used: {},
    memory_used_percent: {},
    memory_free: {},
    memory_total: {},
    netin: {},
    netout: {},
  },
  tmpColumns: { avg: [0, 15] },
});
