import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const LanciscoPortchannel = createSchema({
  schema: 'metrics',
  name: 'metrics_lancisco_portchannel',
  override: defaultLANDefinition,
  columns: {
    data_out: {},
    data_in: {},
    utilization_out: {},
    utilization_in: {},
    unicast_pkts_out: {},
    unicast_pkts_in: {},
    error_out: {},
    error_in: {},
    discards_out: {},
    discards_in: {},
    bits_data_out: {},
    bits_data_in: {},
  },
  tmpColumns: { avg: [4, 9] },
});
