import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const F5loadbalancerVirtualserver = createSchema({
  schema: 'metrics',
  name: 'metrics_f5loadbalancer_virtualserver',
  override: defaultLANDefinition,
  columns: {
    active_connections: { type: 'float8' },
    max_connections: { type: 'float8' },
    bits_data_in: { type: 'float8' },
    bits_data_out: { type: 'float8' },
    connection_rate: { type: 'float8' },
    pkts_in: { type: 'float8' },
    pkts_out: { type: 'float8' },
    conn_duration_min: {},
    conn_duration_max: {},
    conn_duration_mean: {},
  },
  // Same convention as every other per-item LAN subsystem entity (node/pool).
  tmpColumns: { avg: [0, 9] },
});
