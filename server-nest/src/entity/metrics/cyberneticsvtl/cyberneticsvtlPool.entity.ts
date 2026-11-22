import { createSchema, defaultTapeDefinition } from '../CustomSchema';

export const CyberneticsvtlPool = createSchema({
  schema: 'metrics',
  name: 'metrics_cyberneticsvtl_pool',
  override: defaultTapeDefinition,
  columns: {
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_preallocated: {},
    capacity_used_percent: {},
    tapes_total: {},
  },
  tmpColumns: { avg: [0, 9] },
});
