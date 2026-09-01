import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const FirewallciscoMemory = createSchema({
  schema: 'metrics',
  name: 'metrics_firewallcisco_memory',
  override: defaultLANDefinition,
  columns: {
    memory_used_percent: {},
  },
  tmpColumns: { avg: [0, 9] },
});
