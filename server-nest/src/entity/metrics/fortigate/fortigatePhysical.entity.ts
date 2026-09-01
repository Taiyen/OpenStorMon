import { createSchema, defaultLANDefinition } from '../CustomSchema';

// Physical interface metrics. Schema mirrors the canonical LAN class
// columns so cross-technology widgets (Lan.metrics) render the same
// charts for fortigate as for lancisco/lanothers.
export const FortigatePhysical = createSchema({
  schema: 'metrics',
  name: 'metrics_fortigate_physical',
  override: defaultLANDefinition,
  columns: {
    bits_data_in: { type: 'float8' },
    bits_data_out: { type: 'float8' },
    data_in: { type: 'float8' },
    data_out: { type: 'float8' },
    utilization_in: {},
    utilization_out: {},
    error_in: {},
    error_out: {},
    pkts_in: {},
    pkts_out: {},
    unicast_pkts_in: {},
    unicast_pkts_out: {},
    sfp_power_in: {},
    sfp_power_out: {},
  },
  tmpColumns: { avg: [6, 9] },
});
