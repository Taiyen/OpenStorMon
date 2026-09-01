import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const FirewallciscoCpu = createSchema({
  schema: 'metrics',
  name: 'metrics_firewallcisco_cpu',
  override: defaultLANDefinition,
  columns: {
    cpu_usage: {},
  },
  tmpColumns: { avg: [0, 9] },
});
