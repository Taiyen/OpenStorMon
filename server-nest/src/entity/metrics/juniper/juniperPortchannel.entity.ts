import { createSchema, defaultLANDefinition } from '../CustomSchema';

// Aggregated Ethernet (ae*, reth* on SRX clusters) throughput/packet rates.
// Same columns as JuniperPhysical: the juniper microservice's
// collectInterfaceInformation builds both from the same perf counters.
export const JuniperPortchannel = createSchema({
  schema: 'metrics',
  name: 'metrics_juniper_portchannel',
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
