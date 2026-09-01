import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const LanothersDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_lanothers_device',
  override: defaultLANDefinition,
  columns: {
    data_out: {},
    data_in: {},
    unicast_pkts_out: {},
    unicast_pkts_in: {},
    error_out: {},
    error_in: {},
    discards_out: {},
    discards_in: {},
    bits_data_out: {},
    bits_data_in: {},
  },
  tmpColumns: { avg: [4, 9] },
});
