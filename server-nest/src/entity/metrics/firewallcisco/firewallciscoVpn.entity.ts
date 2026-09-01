import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const FirewallciscoVpn = createSchema({
  schema: 'metrics',
  name: 'metrics_firewallcisco_vpn',
  override: defaultLANDefinition,
  columns: {
    ipsec_tunnels:      {},
    vpn_sessions:       {},
    ipsec_rx_bits:      { type: 'float8' },
    ipsec_tx_bits:      { type: 'float8' },
    ike_active_tunnels: {},
    ike_rx_bits:        { type: 'float8' },
    ike_tx_bits:        { type: 'float8' },
  },
  tmpColumns: { avg: [0, 9] },
});
