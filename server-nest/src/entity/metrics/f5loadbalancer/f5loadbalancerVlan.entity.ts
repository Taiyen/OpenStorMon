import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const F5loadbalancerVlan = createSchema({
  schema: 'metrics',
  name: 'metrics_f5loadbalancer_vlan',
  override: defaultLANDefinition,
  columns: {
    // F5's /mgmt/tm/net/vlan/stats gives bits in/out only - no pkts/errors/
    // speed at VLAN level, unlike physical/portchannel.
    bits_data_in: { type: 'float8' },
    bits_data_out: { type: 'float8' },
    data_in: { type: 'float8' },
    data_out: { type: 'float8' },
  },
  tmpColumns: { avg: [0, 9] },
});
