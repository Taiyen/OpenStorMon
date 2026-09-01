import { createSchema, defaultLANDefinition } from '../CustomSchema';

// Device-level rollup of port metrics for LAN fleet Data/Packet pages.
export const FortiswitchDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_fortiswitch_device',
  override: defaultLANDefinition,
  columns: {
    bits_data_in: { type: 'float8' },
    bits_data_out: { type: 'float8' },
    data_in: { type: 'float8' },
    data_out: { type: 'float8' },
    unicast_pkts_in: {},
    unicast_pkts_out: {},
    error_in: {},
    error_out: {},
    discards_in: {},
    discards_out: {},
    // Device-level health from managed-switch/health (float4 percentages / Celsius).
    cpu_usage: {},
    memory_used_percent: {},
    temperature: {},
  },
  tmpColumns: { avg: [0, 15] },
});
