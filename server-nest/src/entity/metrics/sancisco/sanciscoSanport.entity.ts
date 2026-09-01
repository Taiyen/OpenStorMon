import { createSchema, defaultSANDefinition } from '../CustomSchema';

export const SanciscoSanport = createSchema({
  schema: 'metrics',
  name: 'metrics_sancisco_sanport',
  override: defaultSANDefinition,
  columns: {
    data_out: { automaticMax: true },
    data_in: { automaticMax: true },
    frames_out: {},
    frames_in: {},
    bb_credits: {},
    crc_errors: {},
    link_fail: {},
    loss_sync: {},
    utilization_in: {},
    utilization_out: {},
    bits_data_out: {},
    bits_data_in: {},
  },
  tmpColumns: { avg: [2, 9] },
});
