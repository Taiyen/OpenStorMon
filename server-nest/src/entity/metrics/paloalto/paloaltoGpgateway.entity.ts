import { createSchema, defaultLANDefinition } from "../CustomSchema";

export const PaloAltoGpgateway = createSchema({
  schema: "metrics", name: "metrics_paloalto_gpgateway", override: defaultLANDefinition,
  columns: {
    globalprotect_active_tunnels: { type: "float8" }, globalprotect_max_tunnels: { type: "float8" },
    globalprotect_used_percent: {}, globalprotect_auth_failures: { type: "float8" },
    globalprotect_current_users: { type: "float8" },
    globalprotect_connection_successes: { type: "float8" }, globalprotect_connection_failures: { type: "float8" },
    globalprotect_logins: { type: "float8" }, globalprotect_logouts: { type: "float8" },
    globalprotect_ipsec_tunnels: { type: "float8" }, globalprotect_ssl_tunnels: { type: "float8" },
    globalprotect_tunnel_setup_ms: { type: "float8" },
  },
  tmpColumns: { avg: [0, 9] },
});
