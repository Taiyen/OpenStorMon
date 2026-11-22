import { createSchema, defaultLANDefinition } from "../CustomSchema";

export const PaloAltoPortchannel = createSchema({
  schema: "metrics",
  name: "metrics_paloalto_portchannel",
  override: defaultLANDefinition,
  columns: {
    bits_data_in: { type: "float8" },
    bits_data_out: { type: "float8" },
    data_in: { type: "float8" },
    data_out: { type: "float8" },
    utilization_in: {},
    utilization_out: {},
    unicast_pkts_in: { type: "float8" },
    unicast_pkts_out: { type: "float8" },
    error_in: { type: "float8" },
    error_out: { type: "float8" },
    discards_in: { type: "float8" },
    discards_out: { type: "float8" },
  },
  tmpColumns: { avg: [0, 9] },
});
