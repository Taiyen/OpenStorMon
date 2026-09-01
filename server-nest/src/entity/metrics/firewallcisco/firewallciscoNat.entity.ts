import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const FirewallciscoNat = createSchema({
  schema: 'metrics',
  name: 'metrics_firewallcisco_nat',
  override: defaultLANDefinition,
  columns: {
    nat_translations:       {},
    nat_translation_misses: { type: 'float8' },
  },
  tmpColumns: { avg: [0, 9] },
});
