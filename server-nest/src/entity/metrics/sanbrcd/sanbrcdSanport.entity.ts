import { createSchema, defaultSANDefinition } from '../CustomSchema';

export const SanbrcdSanport = createSchema({
  schema: 'metrics',
  name: 'metrics_sanbrcd_sanport',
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
    pcs_errors: {},
    enc_out: {},
    disc_c3: {},
    sfp_power_out: {},
    sfp_power_in: {},
    utilization_in: {},
    utilization_out: {},
    bits_data_out: {},
    bits_data_in: {},
  },
  tmpColumns: { avg: [2, 9] },
});
