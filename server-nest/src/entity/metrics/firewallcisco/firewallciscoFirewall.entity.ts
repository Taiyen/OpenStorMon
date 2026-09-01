import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const FirewallciscoFirewall = createSchema({
  schema: 'metrics',
  name: 'metrics_firewallcisco_firewall',
  override: defaultLANDefinition,
  columns: {
    active_connections: {},
    connection_rate: {},
    max_connections: {},
    packets_dropped: {},
    firewall_drops: {},
    nat_translations: {},
  },
  tmpColumns: { avg: [0, 9] },
});
