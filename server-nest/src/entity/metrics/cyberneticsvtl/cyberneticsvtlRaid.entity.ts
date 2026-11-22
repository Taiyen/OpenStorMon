import { createSchema, defaultTapeDefinition } from "../CustomSchema";

/**
 * `read`/`write` and I/O rates are derived from lifetime counters across
 * successful polls; capacity fields are native RAID gauges.
 */
export const CyberneticsvtlRaid = createSchema({
  schema: "metrics",
  name: "metrics_cyberneticsvtl_raid",
  override: defaultTapeDefinition,
  columns: {
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    raw_capacity_total: {},
    capacity_reclaimable: {},
    capacity_used_percent: {},
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
    read_io: {},
    write_io: {},
    io_pending: {},
    action_progress_percent: {},
  },
  tmpColumns: { avg: [0, 9] },
});
