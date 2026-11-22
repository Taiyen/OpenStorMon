import { createSchema, defaultTapeDefinition } from "../CustomSchema";

/**
 * Physical tape-drive gauges. `data_rate` is normalized from the documented
 * API `xfer-rate-kbs` filter unit to B/s in the collector; the shared metric
 * name matches the other tape platforms' directionless throughput.
 */
export const CyberneticsvtlPhysicalTapeDrive = createSchema({
  schema: "metrics",
  name: "metrics_cyberneticsvtl_physical_tape_drive",
  override: defaultTapeDefinition,
  columns: {
    data_rate: { automaticMax: true },
    average_rwr: {},
    average_ecc: {},
    current_error: {},
  },
  tmpColumns: { avg: [0, 9] },
});
