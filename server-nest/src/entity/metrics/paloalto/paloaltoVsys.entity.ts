import { createSchema, defaultLANDefinition } from "../CustomSchema";

/**
 * Derived interface traffic for one PAN-OS virtual system. These values are
 * rollups of the measured leaf interfaces assigned to the VSYS; they are not
 * native per-VSYS session counters reported by PAN-OS.
 */
export const PaloAltoVsys = createSchema({
  schema: "metrics",
  name: "metrics_paloalto_vsys",
  override: defaultLANDefinition,
  columns: {
    bits_data_in: { type: "float8" },
    bits_data_out: { type: "float8" },
    data_in: { type: "float8" },
    data_out: { type: "float8" },
    unicast_pkts_in: { type: "float8" },
    unicast_pkts_out: { type: "float8" },
    error_in: { type: "float8" },
    error_out: { type: "float8" },
    discards_in: { type: "float8" },
    discards_out: { type: "float8" },
  },
  tmpColumns: { avg: [0, 9] },
});
