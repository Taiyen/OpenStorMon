import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const FirewallciscoHa = createSchema({
  schema: 'metrics',
  name: 'metrics_firewallcisco_ha',
  override: defaultLANDefinition,
  columns: {
    ha_role_active: {},
  },
  tmpColumns: { avg: [0, 9] },
});
