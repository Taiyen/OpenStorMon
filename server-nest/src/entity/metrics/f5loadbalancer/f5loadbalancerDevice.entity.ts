import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const F5loadbalancerDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_f5loadbalancer_device',
  override: defaultLANDefinition,
  columns: {
    cpu_usage: {},
    memory_used_percent: {},
    memory_total: { type: 'float8' },
    memory_used: { type: 'float8' },
    memory_free: { type: 'float8' },
    swap_used: { type: 'float8' },
    swap_free: { type: 'float8' },
    client_connections: { type: 'float8' },
    client_connections_max: { type: 'float8' },
    server_connections: { type: 'float8' },
    server_connections_max: { type: 'float8' },
    bits_data_in: { type: 'float8' },
    bits_data_in_max: { type: 'float8' },
    bits_data_out: { type: 'float8' },
    bits_data_out_max: { type: 'float8' },
    http_requests: { type: 'float8' },
    http_requests_max: { type: 'float8' },
  },
  tmpColumns: { avg: [0, 15] },
});
