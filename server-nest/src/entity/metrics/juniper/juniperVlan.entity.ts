import { createSchema, defaultLANDefinition } from '../CustomSchema';

// VLAN traffic rates, taken from the VLAN's L3 interface (irb.N / vlan.N) by
// the juniper microservice's collectVlanInformation. A logical unit has byte
// and packet counters only — no error/discard lists and no speed, so no
// utilization.
export const JuniperVlan = createSchema({
  schema: 'metrics',
  name: 'metrics_juniper_vlan',
  override: defaultLANDefinition,
  columns: {
    data_in: { type: 'float8' },
    bits_data_in: { type: 'float8' },
    data_out: { type: 'float8' },
    bits_data_out: { type: 'float8' },
    unicast_pkts_in: { type: 'float8' },
    unicast_pkts_out: { type: 'float8' },
  },
  tmpColumns: { avg: [0, 15], max: [16, 17] },
});
