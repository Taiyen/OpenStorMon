import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const FirewallciscoPortchannel = createSchema({
  schema: 'metrics',
  name: 'metrics_firewallcisco_portchannel',
  override: defaultLANDefinition,
  columns: {
    data_out: { type: 'float8' },
    data_in: { type: 'float8' },
    utilization_out: {},
    utilization_in: {},
    unicast_pkts_out: {},
    unicast_pkts_in: {},
    error_out: {},
    error_in: {},
    discards_out: {},
    discards_in: {},
    bits_data_out: { type: 'float8' },
    bits_data_in: { type: 'float8' },
  },
  tmpColumns: { avg: [0, 9] },
});
