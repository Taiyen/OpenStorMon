import { createSchema, defaultLANDefinition } from "../CustomSchema";

export const PaloAltoRoutingpeer = createSchema({
  schema: "metrics", name: "metrics_paloalto_routingpeer", override: defaultLANDefinition,
  columns: {
    routing_peer_up: {},
    routing_prefixes_received: { type: "float8" }, routing_prefixes_accepted: { type: "float8" },
    routing_prefixes_advertised: { type: "float8" }, routing_updates_in: { type: "float8" },
    routing_updates_out: { type: "float8" }, routing_flaps_total: { type: "float8", metricType: "max" },
    routing_flap_events: { type: "float8", metricType: "sum" },
  },
  tmpColumns: { avg: [0, 9] },
});
