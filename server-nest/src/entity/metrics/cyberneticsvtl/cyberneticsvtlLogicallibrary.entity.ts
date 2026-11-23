import { createSchema, defaultTapeDefinition } from '../CustomSchema';

export const CyberneticsvtlLogicalLibrary = createSchema({
  schema: 'metrics',
  name: 'metrics_cyberneticsvtl_logicallibrary',
  override: defaultTapeDefinition,
  columns: {
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_preallocated: {},
    capacity_used_percent: {},
    tapes_total: {},
    drives_total: {},
    drives_with_cartridge: {},
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 9] },
});
