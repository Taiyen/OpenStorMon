import { createSchema, defaultLANDefinition } from '../CustomSchema';

// Canonical LAN port columns shared with lancisco/fortigate physical interfaces.
export const FortiswitchPhysical = createSchema({
  schema: 'metrics',
  name: 'metrics_fortiswitch_physical',
  override: defaultLANDefinition,
  columns: {
    bits_data_in: { type: 'float8' },
    bits_data_out: { type: 'float8' },
    data_in: { type: 'float8' },
    data_out: { type: 'float8' },
    utilization_in: {},
    utilization_out: {},
    unicast_pkts_in: {},
    unicast_pkts_out: {},
    error_in: {},
    error_out: {},
    discards_in: {},
    discards_out: {},
    power_usage: {},
    crc_errors: {},
  },
  tmpColumns: { avg: [0, 9] },
});
