import { createSchema, defaultTapeDefinition } from '../CustomSchema';

export const CyberneticsvtlDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_cyberneticsvtl_device',
  override: defaultTapeDefinition,
  columns: {
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
    drives_total: {},
    drives_with_cartridge: {},
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
    compression_ratio: { automaticMax: true },
    dedupe_ratio: {},
  },
  tmpColumns: { avg: [0, 9] },
});
