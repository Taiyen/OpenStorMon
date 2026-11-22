import { createSchema, defaultTapeDefinition } from "../CustomSchema";

export const CyberneticsvtlStorageDisk = createSchema({
  schema: "metrics",
  name: "metrics_cyberneticsvtl_storage_disk",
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
    temperature: {},
  },
  tmpColumns: { avg: [0, 9] },
});
