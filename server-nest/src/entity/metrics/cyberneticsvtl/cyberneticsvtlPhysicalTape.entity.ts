import { createSchema, defaultTapeDefinition } from "../CustomSchema";

export const CyberneticsvtlPhysicalTape = createSchema({
  schema: "metrics",
  name: "metrics_cyberneticsvtl_physical_tape",
  override: defaultTapeDefinition,
  columns: {
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
    // Lifetime counter: retain the bucket maximum, not an average or sum.
    load_count: { metricType: "max" },
  },
  tmpColumns: { avg: [0, 9] },
});
