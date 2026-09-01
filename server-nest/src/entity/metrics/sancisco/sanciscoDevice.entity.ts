import { createSchema, defaultSANDefinition } from '../CustomSchema';

export const SanciscoDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_sancisco_device',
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
    cpu_system: { automaticMax: true },
    memory_used_percent: {},
    total_errors: {},
    bits_data_out: {},
    bits_data_in: {},
  },
  tmpColumns: { avg: [5, 9] },
});
