import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const FirewallciscoQos = createSchema({
  schema: 'metrics',
  name: 'metrics_firewallcisco_qos',
  override: defaultLANDefinition,
  columns: {
    qos_class_in_bytes:  { type: 'float8' },
    qos_class_out_bytes: { type: 'float8' },
    qos_class_drops:     { type: 'float8' },
  },
  tmpColumns: { avg: [0, 9] },
});
