import { RequestMethod } from '@xormon/request/request.builder';
import { FortigateSchemaMapping } from './Types';

/**
 * Centralized FortiGate REST API endpoint registry.
 *
 * The `phase` value drives ordering inside the api handler:
 *   - phase 0: connection probe (system/status)
 *   - phase 1: architecture + capability detection
 *   - phase 2: health-only signals (sensors, ha-peer, ap_status, ...)
 *   - phase 3: configuration (licensing, ntp, certs, central mgmt, ...)
 *   - phase 4: performance metrics (resource usage, counters, ...)
 *
 * NOTE: Many of these endpoints are also called in phase 4 to refresh counters
 * (e.g. interface/select). Phase numbering reflects ownership for capability
 * gating and skipping; callers may reuse a phase-1 result inside phase 4.
 */
export const FortigateEndpoints: FortigateSchemaMapping = {
  // ------------- Phase 0: connection probe -------------
  systemStatus: {
    url: '/api/v2/monitor/system/status',
    method: RequestMethod.GET,
    phase: 0,
  },

  // ------------- Phase 1: architecture + capability detection -------------
  cmdbVdom: {
    url: '/api/v2/cmdb/system/vdom',
    method: RequestMethod.GET,
    phase: 1,
  },
  cmdbHa: {
    url: '/api/v2/cmdb/system/ha',
    method: RequestMethod.GET,
    phase: 1,
  },
  interfaceSelect: {
    url: '/api/v2/monitor/system/interface/select?vdom=*&include_vlan=true&include_aggregate=true',
    method: RequestMethod.GET,
    phase: 1,
  },
  cmdbInterface: {
    url: '/api/v2/cmdb/system/interface?vdom=*',
    method: RequestMethod.GET,
    phase: 1,
  },
  systemFirmware: {
    url: '/api/v2/monitor/system/firmware',
    method: RequestMethod.GET,
    phase: 1,
  },
  vpnIpsec: {
    url: '/api/v2/monitor/vpn/ipsec?vdom=*',
    method: RequestMethod.GET,
    phase: 1,
  },
  vpnSsl: {
    url: '/api/v2/monitor/vpn/ssl?vdom=*',
    method: RequestMethod.GET,
    phase: 1,
  },
  sdwanHealthCheck: {
    url: '/api/v2/monitor/virtual-wan/health-check?vdom=*',
    method: RequestMethod.GET,
    phase: 1,
  },
  linkMonitor: {
    url: '/api/v2/monitor/system/link-monitor?vdom=*',
    method: RequestMethod.GET,
    phase: 1,
  },
  bgpNeighbors: {
    url: '/api/v2/monitor/router/bgp/neighbors?vdom=*',
    method: RequestMethod.GET,
    phase: 1,
  },
  bgpNeighbors6: {
    url: '/api/v2/monitor/router/bgp/neighbors6?vdom=*',
    method: RequestMethod.GET,
    phase: 1,
  },
  ospfNeighbors: {
    url: '/api/v2/monitor/router/ospf/neighbors?vdom=*',
    method: RequestMethod.GET,
    phase: 1,
  },
  haStatistics: {
    url: '/api/v2/monitor/system/ha-statistics',
    method: RequestMethod.GET,
    phase: 1,
  },
  managedSwitches: {
    // Cross-VDOM light status. `vdom=*` is mandatory: a bare call is scoped to the
    // management VDOM only, so switches managed under another VDOM come back as an
    // empty HTTP 200 and the device looks like it has no FortiSwitch. Bare and the
    // legacy heavy URL live in ENDPOINT_FALLBACK_PATHS as fallbacks.
    url: '/api/v2/monitor/switch-controller/managed-switch/status?vdom=*&start=0&count=1000',
    method: RequestMethod.GET,
    phase: 1,
  },
  cmdbManagedSwitch: {
    // description/switch-id label source when /status omits `name` (7.4+).
    url: '/api/v2/cmdb/switch-controller/managed-switch',
    method: RequestMethod.GET,
    phase: 1,
  },
  managedAps: {
    url: '/api/v2/monitor/wifi/managed_ap?vdom=*&start=0&count=1000',
    method: RequestMethod.GET,
    phase: 1,
  },

  // ------------- Phase 2: health -------------
  sensorInfo: {
    url: '/api/v2/monitor/system/sensor-info?vdom=root',
    method: RequestMethod.GET,
    phase: 2,
  },
  haChecksums: {
    url: '/api/v2/monitor/system/ha-checksums?scope=global',
    method: RequestMethod.GET,
    phase: 2,
  },
  haPeer: {
    url: '/api/v2/monitor/system/ha-peer',
    method: RequestMethod.GET,
    phase: 2,
    minVersion: '7.4.0',
  },
  apStatus: {
    url: '/api/v2/monitor/wifi/ap_status?vdom=*',
    method: RequestMethod.GET,
    phase: 2,
  },
  fortimanagerStatus: {
    url: '/api/v2/monitor/system/fortimanager/status?vdom=*',
    method: RequestMethod.GET,
    phase: 2,
  },
  fortianalyzer: {
    url: '/api/v2/monitor/log/fortianalyzer?vdom=*',
    method: RequestMethod.GET,
    phase: 2,
  },
  centralManagement: {
    url: '/api/v2/monitor/system/central-management/status?skip_detect=true',
    method: RequestMethod.GET,
    phase: 2,
  },
  availableCertificates: {
    url: '/api/v2/monitor/system/available-certificates',
    method: RequestMethod.GET,
    phase: 2,
  },
  managedSwitchHealth: {
    // Per-switch CPU/memory/temperature/uptime/fan/overall health, keyed by serial.
    // `vdom=*` for the same cross-VDOM reason as the inventory endpoint; the bare
    // path stays as a fallback in ENDPOINT_FALLBACK_PATHS.
    url: '/api/v2/monitor/switch-controller/managed-switch/health?vdom=*',
    method: RequestMethod.GET,
    phase: 2,
  },
  managedSwitchPortStats: {
    // Only source of rx/tx counters on 7.4+ (inline port_stats is empty).
    // `vdom=*` for cross-VDOM discovery; bare variants live in the fallback list.
    url: '/api/v2/monitor/switch-controller/managed-switch/port-stats?vdom=*&start=0&count=1000',
    method: RequestMethod.GET,
    phase: 2,
  },

  // ------------- Phase 3: configuration -------------
  systemTime: {
    url: '/api/v2/monitor/system/time?vdom=root',
    method: RequestMethod.GET,
    phase: 3,
  },
  cmdbGlobal: {
    url: '/api/v2/cmdb/system/global',
    method: RequestMethod.GET,
    phase: 3,
  },
  ntpStatus: {
    url: '/api/v2/monitor/system/ntp/status?vdom=*',
    method: RequestMethod.GET,
    phase: 3,
  },
  transceivers: {
    url: '/api/v2/monitor/system/interface/transceivers?scope=global',
    method: RequestMethod.GET,
    phase: 3,
  },
  licenseStatus: {
    url: '/api/v2/monitor/license/status/select',
    method: RequestMethod.GET,
    phase: 3,
  },
  webUiState: {
    url: '/api/v2/monitor/web-ui/state',
    method: RequestMethod.GET,
    phase: 3,
  },
  vpnSslStats: {
    url: '/api/v2/monitor/vpn/ssl/stats?vdom=*',
    method: RequestMethod.GET,
    phase: 3,
  },

  // ------------- Phase 4: performance -------------
  resourceUsageGlobal: {
    url: '/api/v2/monitor/system/resource/usage?scope=global&interval=1-min',
    method: RequestMethod.GET,
    phase: 4,
  },
  performanceStatus: {
    url: '/api/v2/monitor/system/performance/status',
    method: RequestMethod.GET,
    phase: 4,
  },
  resourceUsagePerVdom: {
    url: '/api/v2/monitor/system/resource/usage?vdom=*&interval=1-min',
    method: RequestMethod.GET,
    phase: 4,
  },
  vdomResource: {
    url: '/api/v2/monitor/system/vdom-resource?vdom=*',
    method: RequestMethod.GET,
    phase: 4,
  },
  bgpPaths: {
    url: '/api/v2/monitor/router/bgp/paths?vdom=*&count=10000',
    method: RequestMethod.GET,
    phase: 4,
  },
  bgpPaths6: {
    url: '/api/v2/monitor/router/bgp/paths6?vdom=*&count=10000',
    method: RequestMethod.GET,
    phase: 4,
  },

  // ------------- Auth / cleanup endpoints (no phase, called explicitly) -------------
  loginCheck: {
    url: '/logincheck',
    method: RequestMethod.POST,
    phase: 0,
  },
  logout: {
    url: '/logout',
    method: RequestMethod.POST,
    phase: 0,
  },
};

/** Subset of endpoints that must NEVER be called (out-of-scope). */
export const FORTIGATE_BLOCKED_PATHS = new Set<string>([
  '/api/v2/monitor/firewall/policy/select',
  '/api/v2/cmdb/firewall/policy',
  '/api/v2/monitor/firewall/ippool',
  '/api/v2/monitor/user/fsso',
  '/api/v2/monitor/system/sdn-connector/status',
]);
