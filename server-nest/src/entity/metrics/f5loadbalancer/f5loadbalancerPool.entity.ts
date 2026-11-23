import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const F5loadbalancerPool = createSchema({
  schema: 'metrics',
  name: 'metrics_f5loadbalancer_pool',
  override: defaultLANDefinition,
  columns: {
    active_connections: { type: 'float8' },
    max_connections: { type: 'float8' },
    active_members: {},
    available_members: {},
    total_members: {},
    bits_data_in: { type: 'float8' },
    bits_data_out: { type: 'float8' },
    connection_rate: { type: 'float8' },
    pkts_in: { type: 'float8' },
    pkts_out: { type: 'float8' },
  },
  // Same convention as every other per-item LAN subsystem entity.
  tmpColumns: { avg: [0, 9] },
});
