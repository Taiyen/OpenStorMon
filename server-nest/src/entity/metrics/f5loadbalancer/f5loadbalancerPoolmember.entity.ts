import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const F5loadbalancerPoolmember = createSchema({
  schema: 'metrics',
  name: 'metrics_f5loadbalancer_poolmember',
  override: defaultLANDefinition,
  columns: {
    active_connections: { type: 'float8' },
    max_connections: { type: 'float8' },
    bits_data_in: { type: 'float8' },
    bits_data_out: { type: 'float8' },
    connection_rate: { type: 'float8' },
  },
  // Same convention as every other per-item LAN subsystem entity (node/pool/virtualserver).
  tmpColumns: { avg: [0, 9] },
});
