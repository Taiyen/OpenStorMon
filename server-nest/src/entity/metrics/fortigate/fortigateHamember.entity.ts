import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const FortigateHamember = createSchema({
  schema: 'metrics',
  name: 'metrics_fortigate_hamember',
  override: defaultLANDefinition,
  columns: {
    cpu_usage: {},
    memory_used_percent: {},
    network_usage: {},
    sessions_total: {},
    packet_rate: { type: 'float8' },
    data_rate: { type: 'float8' },
    virus_events_total: { type: 'float8' },
    ips_events_total: { type: 'float8' },
  },
  tmpColumns: { avg: [0, 9] },
});
