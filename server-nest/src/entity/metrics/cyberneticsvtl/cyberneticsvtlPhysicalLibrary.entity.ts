import { createSchema, defaultTapeDefinition } from "../CustomSchema";

export const CyberneticsvtlPhysicalLibrary = createSchema({
  schema: "metrics",
  name: "metrics_cyberneticsvtl_physical_library",
  override: defaultTapeDefinition,
  columns: {
    tapes_total: {},
    drives_total: {},
    slots_total: {},
    slots_normal: {},
    slots_import_export: {},
    slots_used: {},
    slots_used_percent: {},
  },
  tmpColumns: { avg: [0, 9] },
});
