import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const F5loadbalancerPhysical = createSchema({
  schema: 'metrics',
  name: 'metrics_f5loadbalancer_physical',
  override: defaultLANDefinition,
  columns: {
    bits_data_in: { type: 'float8' },
    bits_data_out: { type: 'float8' },
    data_in: { type: 'float8' },
    data_out: { type: 'float8' },
    utilization_in: {},
    utilization_out: {},
    // F5 reports one combined error/drop counter per port, not direction-split
    // like FortiGate's rx_errors/tx_errors.
    errors: { type: 'float8' },
    discards: { type: 'float8' },
    // Total packet rate (F5 has no unicast/multicast/broadcast split).
    unicast_pkts_in: { type: 'float8' },
    unicast_pkts_out: { type: 'float8' },
  },
  tmpColumns: { avg: [0, 9] },
});
