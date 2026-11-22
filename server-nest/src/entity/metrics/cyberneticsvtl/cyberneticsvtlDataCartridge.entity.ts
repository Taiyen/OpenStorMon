import { createSchema, defaultTapeDefinition } from "../CustomSchema";

/**
 * `mounted_drive_*` attributes the currently mounted drive throughput to the
 * tape; the appliance does not expose a persistent per-tape throughput counter.
 */
export const CyberneticsvtlDataCartridge = createSchema({
  schema: "metrics",
  name: "metrics_cyberneticsvtl_data_cartridge",
  override: defaultTapeDefinition,
  columns: {
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_preallocated: {},
    capacity_used_percent: {},
    compression_ratio: {},
    dedupe_ratio: {},
    mounted_drive_read: { automaticMax: true },
    mounted_drive_write: { automaticMax: true },
    mounted_drive_data_rate: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 9] },
});
