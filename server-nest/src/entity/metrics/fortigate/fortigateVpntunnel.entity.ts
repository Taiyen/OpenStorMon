import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const FortigateVpntunnel = createSchema({
  schema: 'metrics',
  name: 'metrics_fortigate_vpntunnel',
  override: defaultLANDefinition,
  columns: {
    ipsec_tx_bits: { type: 'float8' },
    ipsec_rx_bits: { type: 'float8' },
  },
  tmpColumns: { avg: [0, 9] },
});
