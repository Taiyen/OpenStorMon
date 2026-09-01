import { createSchema, defaultLANDefinition } from '../CustomSchema';

// VLAN sub-interface metrics. Same shape as physical -- a VLAN sub-iface
// reports its own RX/TX traffic distinct from the parent. `speed_bps` is
// usually inherited from the parent and may be null.
export const FortigateVlan = createSchema({
  schema: 'metrics',
  name: 'metrics_fortigate_vlan',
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
