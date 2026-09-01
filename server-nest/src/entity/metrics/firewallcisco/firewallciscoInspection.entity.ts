import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const FirewallciscoInspection = createSchema({
  schema: 'metrics',
  name: 'metrics_firewallcisco_inspection',
  override: defaultLANDefinition,
  columns: {
    virus_events_total:  { type: 'float8' },
    ips_events_total:    { type: 'float8' },
    url_filter_requests: { type: 'float8' },
    url_filter_blocked:  { type: 'float8' },
    auth_requests:       { type: 'float8' },
    auth_failures:       { type: 'float8' },
  },
  tmpColumns: { avg: [0, 9] },
});
