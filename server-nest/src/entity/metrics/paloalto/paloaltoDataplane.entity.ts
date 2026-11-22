import { createSchema, defaultLANDefinition } from "../CustomSchema";

export const PaloAltoDataplane = createSchema({
  schema: "metrics", name: "metrics_paloalto_dataplane", override: defaultLANDefinition,
  columns: {
    dataplane_cpu_usage: {}, packet_buffer_used_percent: {},
    packet_descriptor_used_percent: {}, onchip_descriptor_used_percent: {},
    flow_lookup_used_percent: {}, flow_fastpath_used_percent: {}, flow_slowpath_used_percent: {},
  },
  tmpColumns: { avg: [0, 9] },
});
