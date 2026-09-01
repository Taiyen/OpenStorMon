import { createSchema, defaultLANDefinition } from '../CustomSchema';

// Tunnel-style virtual interface metrics (ssl.root, tunnel_*, to-*). FortiOS
// reports them through the same `interface/select` endpoint, so the column
// shape mirrors physical. `speed_bps` is typically null for tunnels.
export const FortigateTunnel = createSchema({
  schema: 'metrics',
  name: 'metrics_fortigate_tunnel',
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
