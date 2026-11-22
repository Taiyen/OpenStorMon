import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const F5loadbalancerNode = createSchema({
  schema: 'metrics',
  name: 'metrics_f5loadbalancer_node',
  override: defaultLANDefinition,
  columns: {
    active_connections: { type: 'float8' },
    max_connections: { type: 'float8' },
    bits_data_in: { type: 'float8' },
    bits_data_out: { type: 'float8' },
    connection_rate: { type: 'float8' },
    pkts_in: { type: 'float8' },
    pkts_out: { type: 'float8' },
  },
  tmpColumns: { avg: [0, 9] },
});
