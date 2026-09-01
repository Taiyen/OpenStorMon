import { createSchema, defaultSANDefinition } from '../CustomSchema';

export const SanbrcdrestapiDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_sanbrcdrestapi_device',
  override: defaultSANDefinition,
  columns: {
    cpu_system: { automaticMax: true },
    memory_used_percent: {},
    memory_used: {},
    flash_memory_used_percent: {},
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
    total_errors: {},
    bits_data_out: {},
    bits_data_in: {},
  },
  tmpColumns: { avg: [1, 9] },
});
