import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const FirewallciscoBgp = createSchema({
  schema: 'metrics',
  name: 'metrics_firewallcisco_bgp',
  override: defaultLANDefinition,
  columns: {
    bgp_peer_up:          {},
    bgp_updates_in:       { type: 'float8' },
    bgp_updates_out:      { type: 'float8' },
    bgp_established_time: {},
  },
  tmpColumns: { avg: [0, 9] },
});
