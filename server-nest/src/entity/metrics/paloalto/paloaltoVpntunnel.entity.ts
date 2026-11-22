import { createSchema, defaultLANDefinition } from "../CustomSchema";

export const PaloAltoVpntunnel = createSchema({
  schema: "metrics",
  name: "metrics_paloalto_vpntunnel",
  override: defaultLANDefinition,
  columns: {
    ipsec_tx_bits: { type: "float8" },
    ipsec_rx_bits: { type: "float8" },
    ipsec_tx_packets: { type: "float8" },
    ipsec_rx_packets: { type: "float8" },
    ipsec_rekeys: { type: "float8" },
    ipsec_errors: { type: "float8" },
    ipsec_drops: { type: "float8" },
  },
  tmpColumns: { avg: [0, 9] },
});
