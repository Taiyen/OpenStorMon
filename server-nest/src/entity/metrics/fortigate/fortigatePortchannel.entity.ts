import { createSchema, defaultLANDefinition } from '../CustomSchema';

// Aggregate (LACP) interface metrics. Same shape as physical -- the aggregate
// reports the SUM of its member ports' counters, plus `speed_bps` is the
// aggregated negotiated speed (typically N x member_speed).
export const FortigatePortchannel = createSchema({
  schema: 'metrics',
  name: 'metrics_fortigate_portchannel',
  override: defaultLANDefinition,
  columns: {
    bits_data_in: { type: 'float8' },
    bits_data_out: { type: 'float8' },
    data_in: { type: 'float8' },
    data_out: { type: 'float8' },
    utilization_in: {},
    utilization_out: {},
    error_in: {},
    error_out: {},
    pkts_in: {},
    pkts_out: {},
    unicast_pkts_in: {},
    unicast_pkts_out: {},
  },
  tmpColumns: { avg: [0, 9] },
});
