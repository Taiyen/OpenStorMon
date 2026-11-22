import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const F5loadbalancerPortchannel = createSchema({
  schema: 'metrics',
  name: 'metrics_f5loadbalancer_portchannel',
  override: defaultLANDefinition,
  columns: {
    bits_data_in: { type: 'float8' },
    bits_data_out: { type: 'float8' },
    data_in: { type: 'float8' },
    data_out: { type: 'float8' },
    utilization_in: {},
    utilization_out: {},
    // Total packet rate (F5 has no unicast/multicast/broadcast split).
    unicast_pkts_in: { type: 'float8' },
    unicast_pkts_out: { type: 'float8' },
  },
  // Same convention as every other per-item F5 subsystem entity.
  tmpColumns: { avg: [0, 9] },
});
