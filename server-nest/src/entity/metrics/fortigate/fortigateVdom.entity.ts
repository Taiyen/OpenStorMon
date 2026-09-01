import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const FortigateVdom = createSchema({
  schema: 'metrics',
  name: 'metrics_fortigate_vdom',
  override: defaultLANDefinition,
  columns: {
    cpu_usage: {},
    memory_used_percent: {},
    sessions_total: {},
    ipv4_sessions_total: {},
    ipv6_sessions_total: {},
    setup_ratio: {},
  },
  tmpColumns: { avg: [0, 9] },
});
