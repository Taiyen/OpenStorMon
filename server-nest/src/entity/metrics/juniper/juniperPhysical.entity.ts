import { createSchema, defaultLANDefinition } from '../CustomSchema';

// Physical interface throughput/packet counters.
// Column names match the snake_case perf payload built by the juniper
// microservice's collectInterfaceInformation (perfRawGovern keys).
export const JuniperPhysical = createSchema({
  schema: 'metrics',
  name: 'metrics_juniper_physical',
  override: defaultLANDefinition,
  columns: {
    data_in: { type: 'float8' },
    bits_data_in: { type: 'float8' },
    utilization_in: {},
    data_out: { type: 'float8' },
    bits_data_out: { type: 'float8' },
    utilization_out: {},
    unicast_pkts_in: { type: 'float8' },
    unicast_pkts_out: { type: 'float8' },
    error_in: { type: 'float8' },
    error_out: { type: 'float8' },
    discards_in: { type: 'float8' },
    discards_out: { type: 'float8' },
  },
  tmpColumns: { avg: [0, 15], max: [16, 17] },
});