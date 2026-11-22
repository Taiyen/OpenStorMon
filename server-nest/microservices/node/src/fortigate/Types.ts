import { RequestMethod } from '@xormon/request/request.builder';

/**
 * FortiGate microservice type definitions.
 *
 * All API DTO interfaces in this file were verified against:
 *   - fortigate_exporter Go probe parsers
 *     (/home/xormon/forti_gate/fortigate_exporter/pkg/probe/*.go)
 *   - canonical jsonnet sample responses
 *     (/home/xormon/forti_gate/fortigate_exporter/pkg/probe/testdata/*.jsonnet)
 *   - live simulator snapshots
 *     (https://127.0.0.1:8443, sosed into /tmp/fortigate_probe/<id>.json)
 *
 * Audit table with the verified shape of every endpoint is in
 * .cursor/projects/fortigate/07-endpoint-reality.md.
 *
 * Fields stay optional with `?` to remain forward-compatible across FortiOS
 * minor releases. Where a field has a different name in different firmwares
 * (e.g. `remote_as` string vs number) the type union covers both shapes.
 */

/**
 * Hostcfg props for a FortiGate device. Mirrors common/hostcfgs/fortigate.data.ts
 * (keep in sync). The microservice receives this object from the scheduler in
 * `taskInfo.data` for both `test` and `fetch` tasks.
 */
export interface FortigateProps {
  hostcfg_id: string;
  hostalias: string;
  microservice: string;
  hw_type?: string;
  debug: string;
  fetch?: string;

  host: string;
  port: number;
  authType: 'token' | 'session';
  apiToken?: string;
  apiUsername?: string;
  apiPassword?: string;
}

export interface TaskInfo {
  jwt: string;
  task: string;
  data: FortigateProps;
}

/**
 * Auth header bag carried across requests. Token mode populates `Authorization`,
 * session mode populates `Cookie` and `X-CSRFTOKEN` (CSRF only mandatory on
 * non-GET requests, but we attach it everywhere for safety).
 */
export interface AuthHeaders {
  Authorization?: string;
  Cookie?: string;
  'X-CSRFTOKEN'?: string;
}

/** Endpoint descriptor used by the api handler / endpoint registry. */
export type FortigateSchemaEndpoint = {
  url: string;
  method: RequestMethod;
  /**
   * Phase that owns this endpoint. Used to gate phase 2-4 calls and to keep
   * phase 0/1 tight (test connection + capability detection).
   */
  phase: 0 | 1 | 2 | 3 | 4;
  /** Vendor min version that supports the endpoint, e.g. "7.4.0". */
  minVersion?: string;
};

export type FortigateSchemaMapping = Record<string, FortigateSchemaEndpoint>;

// =============================================================================
// Capability flags (phase 1)
// =============================================================================

export interface FortigateCapabilities {
  hasVpn: boolean;
  hasSslVpn: boolean;
  hasSdwan: boolean;
  hasLinkMonitor: boolean;
  hasBgp: boolean;
  hasOspf: boolean;
  hasHA: boolean;
  hasFortiSwitch: boolean;
  hasFortiAP: boolean;
}

// =============================================================================
// system/status -- probe: system_status.go, sample: status.jsonnet
// =============================================================================
//
// Live envelope:
//   { http_method, results: { hostname, model, model_name, log_disk_status, ... },
//     serial, version, build, status, vdom }
//
// `serial`, `version`, `build` are TOP-LEVEL fields outside `results`.
// FortigateApiHandler.unwrapEnvelope merges them into the unwrapped object.
//
export interface FortigateSystemStatus {
  hostname?: string;
  serial?: string;
  version?: string;
  build?: number | string;
  model?: string;
  model_name?: string;
  log_disk_status?: 'available' | 'need_format' | 'not_available' | string;
  current_time?: string;
}

// =============================================================================
// cmdb/system/vdom -- live snapshot only (probe does not cover cmdb)
// =============================================================================
//
// Sample: results: [{ name, status, "short-name", "vdom-type", "np-vdom-group",
//                     "traffic-priority", "vcluster-id" }]
//
export interface FortigateVdom {
  name: string;
  status?: 'enable' | 'disable' | string;
  short_name?: string;
  vdom_type?: 'admin' | 'traffic' | string;
  vcluster_id?: number;
}

// =============================================================================
// cmdb/system/ha -- live snapshot only
// =============================================================================
export interface FortigateHaConfig {
  mode?: 'standalone' | 'a-p' | 'a-a' | string;
  group_name?: string;
  group_id?: number;
  priority?: number;
  hbdev?: string;
  monitor?: string;
  override?: 'enable' | 'disable' | string;
  schedule?: string;
}

// =============================================================================
// cmdb/system/global -- live snapshot only
// =============================================================================
export interface FortigateGlobalConfig {
  hostname?: string;
  alias?: string;
  admin_port?: number;
  admin_sport?: number;
  admintimeout?: number;
  language?: string;
  timezone?: string;
  vdom_mode?: 'no-vdom' | 'multi-vdom' | string;
}

// =============================================================================
// system/interface/select -- probe: system_interface.go, sample: interface.jsonnet
// =============================================================================
//
// Real shape: array of `{ results: { [ifaceName]: ifaceData }, vdom }`
// per VDOM with `vdom=*`. Iface fields:
//   id, name, alias, mac, ip, mask, link (bool),
//   speed (Mbps; float in some firmwares), duplex (0|1; 1=full),
//   tx_packets, rx_packets, tx_bytes, rx_bytes, tx_errors, rx_errors,
//   vlanid? (when include_vlan=true; sub-interface VLAN ID),
//   interface? (parent iface name when this is a VLAN sub-iface),
//   aggregate? ('lacp'), aggregate_member? ([memberName]) when include_aggregate=true
//
// cmdb/system/interface -- config metadata (type, role, member, ...)
export interface FortigateInterfaceConfigMember {
  interface_name?: string;
}

export interface FortigateInterfaceConfig {
  name: string;
  vdom?: string;
  type?: string;
  role?: string;
  dedicated_to?: string;
  fortilink?: string;
  aggregate_type?: string;
  member?: FortigateInterfaceConfigMember[];
  description?: string;
  alias?: string;
  status?: string;
  mode?: string;
}

export interface FortigateSystemFirmware {
  product?: string;
  version?: string;
  build?: number | string;
  updatesAvailable: number;
}

export interface FortigateInterface {
  name: string;
  vdom?: string;
  alias?: string;
  link?: boolean;
  /** Negotiated speed in Mbps (FortiOS reports Mbps directly here). */
  speed?: number;
  /** FortiOS reports `1` for full duplex, `0` for half. */
  duplex?: 'full' | 'half' | 0 | 1;
  vlanid?: number;
  /** Parent iface name when this is a VLAN sub-iface (FortiOS field `interface`). */
  parent_interface?: string;
  /** LACP aggregation type when present. */
  aggregate?: string;
  /** Member port names when aggregate type set. */
  aggregate_member?: string[];
  ip?: string;
  mask?: number;
  mac?: string;
  rx_bytes?: number;
  tx_bytes?: number;
  rx_packets?: number;
  tx_packets?: number;
  rx_errors?: number;
  tx_errors?: number;
}

// =============================================================================
// system/interface/transceivers -- probe: system_interface_transceivers.go
// =============================================================================
export interface FortigateTransceiver {
  interface?: string;
  vendor?: string;
  vendor_part_number?: string;
  vendor_serial_number?: string;
  type?: string;
}

// =============================================================================
// vpn/ipsec -- sample: ipsec.jsonnet
// =============================================================================
//
// Each tunnel: { name, comments, type, rgwy, tun_id, creation_time,
//                incoming_bytes, outgoing_bytes, "wizard-type",
//                proxyid: [{ p2name, p2serial, status, expire,
//                            incoming_bytes, outgoing_bytes,
//                            proxy_src: [{subnet, port, protocol, protocol_name}],
//                            proxy_dst: [...] }] }
//
// `proxy_src`/`proxy_dst` are ARRAYs of selector objects (one per phase-2
// selector pair). Some older firmwares may emit a plain string -- handle both.
//
export interface FortigateProxySelector {
  subnet?: string;
  port?: number;
  protocol?: number;
  protocol_name?: string;
}

export interface FortigateIpsecPhase2 {
  p2name?: string;
  p2serial?: number;
  status?: 'up' | 'down' | string;
  expire?: number;
  incoming_bytes?: number;
  outgoing_bytes?: number;
  proxy_src?: string | FortigateProxySelector | FortigateProxySelector[];
  proxy_dst?: string | FortigateProxySelector | FortigateProxySelector[];
}

export interface FortigateIpsecTunnel {
  name?: string;
  vdom?: string;
  comments?: string;
  type?: 'automatic' | 'manual' | string;
  rgwy?: string;
  tun_id?: string;
  creation_time?: number;
  incoming_bytes?: number;
  outgoing_bytes?: number;
  proxyid?: FortigateIpsecPhase2[];
}

// =============================================================================
// vpn/ssl + vpn/ssl/stats
// =============================================================================
//
// Live session: { index, user_name, remote_host, last_login_time,
//                 last_login_timestamp, subsession_desc, subsession_type,
//                 subsessions: [{aip, in_bytes, out_bytes, mode, parent_index,
//                                type, desthost, index}] }
//
export interface FortigateSslVpnSubsession {
  index?: number;
  parent_index?: number;
  aip?: string;
  desthost?: string;
  in_bytes?: number;
  out_bytes?: number;
  mode?: 'Tunnel' | 'Web' | string;
  type?: string;
}

export interface FortigateSslVpnSession {
  index?: number;
  vdom?: string;
  user_name?: string;
  remote_host?: string;
  last_login_time?: string;
  last_login_timestamp?: number;
  subsession_desc?: string;
  subsession_type?: 'Tunnel' | 'Web' | string;
  subsessions?: FortigateSslVpnSubsession[];
}

export interface FortigateSslVpnStats {
  vdom?: string;
  conserve_mode?: boolean;
  current?: { users?: number; tunnels?: number; connections?: number };
  max?: { users?: number; tunnels?: number; connections?: number };
}

// =============================================================================
// virtual-wan/health-check + system/link-monitor
// =============================================================================
//
// Both endpoints share a DOUBLE-NESTED MAP shape:
//   results: { [monitorName]: { [memberName]: {status, latency, jitter,
//                                              packet_loss, packet_sent,
//                                              packet_received, session,
//                                              tx_bandwidth, rx_bandwidth,
//                                              state_changed, sla_targets_met?} } }
//
// During normalisation we flatten into rows tagged with `monitor` + `member`.
//
export interface FortigateHealthCheckMember {
  vdom?: string;
  /** Outer map key: SLA / monitor name. */
  monitor?: string;
  /** Inner map key: link / member name. */
  member?: string;
  status?: 'up' | 'down' | 'disable' | 'error' | string;
  latency?: number;
  jitter?: number;
  packet_loss?: number;
  packet_sent?: number;
  packet_received?: number;
  session?: number;
  tx_bandwidth?: number;
  rx_bandwidth?: number;
  state_changed?: number;
  sla_targets_met?: number[];
}

// `linkMonitor` and `sdwan` share the same shape; we keep separate aliases for
// downstream readability.
export type FortigateLinkMonitor = FortigateHealthCheckMember;
export type FortigateSdwanHealthCheck = FortigateHealthCheckMember;

// =============================================================================
// router/bgp/neighbors[6] + router/bgp/paths[6]
// =============================================================================
//
// Probe: bgp_neighbors.go. Sample (pre-7.4): remote_as = "1337" (string).
// Live (7.4): remote_as = 15428 (number).
//
export interface FortigateBgpNeighbor {
  vdom?: string;
  neighbor_ip?: string;
  local_ip?: string;
  remote_as?: number | string;
  admin_status?: boolean;
  state?: 'Established' | 'Active' | 'Connect' | 'Idle' | 'OpenSent' | 'OpenConfirm' | string;
  type?: 'ipv4' | 'ipv6';
  /** Path count, stitched from `bgp/paths` in phase 4. */
  paths?: number;
}

// =============================================================================
// router/ospf/neighbors -- probe: ospf_neighbors.go
// =============================================================================
export interface FortigateOspfNeighbor {
  vdom?: string;
  neighbor_ip?: string;
  router_id?: string;
  state?: 'Down' | 'Attempt' | 'Init' | 'Two way' | 'Exchange start'
        | 'Exchange' | 'Loading' | 'Full' | string;
  priority?: number;
}

// =============================================================================
// system/ha-statistics -- probe: system_ha_statistics.go
// =============================================================================
//
// Member fields (NOTE the FortiOS naming, NOT what we used to call it):
//   hostname, serial_no, sessions, tnow, tpacket, vir_usage, intr_usage,
//   net_usage, tbyte, cpu_usage, mem_usage
//
export interface FortigateHaMember {
  vdom?: string;
  hostname?: string;
  serial_no?: string;
  sessions?: number;
  tnow?: number;
  /** Total packets handled (counter). */
  tpacket?: number;
  /** Total bytes transferred (counter). */
  tbyte?: number;
  vir_usage?: number;
  intr_usage?: number;
  net_usage?: number;
  cpu_usage?: number;
  /** FortiOS field is `mem_usage`, NOT `memory_usage`. */
  mem_usage?: number;
}

// =============================================================================
// system/ha-peer -- probe: system_ha_peer.go
// =============================================================================
//
// Live: results: [{ hostname, serial_no, master (bool), primary (bool),
//                   priority, vcluster_id }]
//
// Role is expressed via `master`/`primary` flags, NOT a `status` string.
//
export interface FortigateHaPeer {
  hostname?: string;
  serial_no?: string;
  master?: boolean;
  primary?: boolean;
  priority?: number;
  vcluster_id?: number;
}

// =============================================================================
// system/ha-checksums -- probe: system_ha_checksum.go
// =============================================================================
//
// Live: results: [{ serial_no, is_root_master (1|0), is_manage_master (1|0),
//                   checksum: { all, global, root, [vdomName: hash] } }]
//
// `checksum` is an OBJECT, not a string. Compare per-key across members to
// derive in-sync status.
//
export interface FortigateHaChecksum {
  serial_no?: string;
  is_root_master?: number | boolean;
  is_manage_master?: number | boolean;
  checksum?: Record<string, string>;
}

// =============================================================================
// switch-controller/managed-switch/status -- probe: managed_switch.go
// =============================================================================
//
// Switch row contains TWO parallel sub-structures keyed by interface name:
//   ports: [{ interface, status, duplex, speed, port_power, power_status,
//             vlan, fortilink_port, poe_capable, poe_status }]
//   port_stats: { [portName]: { rx-bytes, tx-bytes, rx-packets, tx-packets,
//                               rx-ucast, tx-ucast, rx-mcast, tx-mcast,
//                               rx-bcast, tx-bcast, rx-errors, tx-errors,
//                               rx-drops, tx-drops, rx-oversize, tx-oversize,
//                               undersize, fragments, jabbers, collisions,
//                               crc-alignments, l3packets } }
//
// We MERGE both into a single `ports` array indexed by interface name. JSON
// keys with dashes are translated to underscores so TS can use them.
//
export interface FortigateManagedSwitchPort {
  /** Interface name (FortiOS field `interface`). */
  interface_name?: string;
  description?: string;
  status?: 'up' | 'down' | string;
  duplex?: 'full' | 'half' | string;
  /** Negotiated speed in Mbps (port-level value, not Gbps). */
  speed?: number;
  port_power?: number;
  power_status?: number;
  vlan?: string;
  fortilink_port?: boolean;
  /** When `fortilink_port=true`, this names the port on the FortiGate that
   * the switch is uplinked to. Used for topology FortiLink edges. */
  fgt_peer_port_name?: string;
  fgt_peer_device_name?: string;
  isl_peer_device_name?: string;
  isl_peer_port_name?: string;
  isl_peer_trunk_name?: string;
  mclag?: boolean;
  mclag_icl?: boolean;
  poe_capable?: boolean;
  poe_status?: 'enabled' | 'disabled' | string;
  // Counter pairs (translated from dashed JSON keys).
  // Field set aligned with fortigate_exporter/pkg/probe/managed_switch.go
  // (Port + PortStat). `transceiver=true` is on the URL but the probe does
  // not map optical power; SFP dBm is not available on managed-switch ports.
  rx_bytes?: number;
  tx_bytes?: number;
  rx_packets?: number;
  tx_packets?: number;
  rx_ucast?: number;
  tx_ucast?: number;
  rx_mcast?: number;
  tx_mcast?: number;
  rx_bcast?: number;
  tx_bcast?: number;
  rx_errors?: number;
  tx_errors?: number;
  rx_drops?: number;
  tx_drops?: number;
  rx_oversize?: number;
  tx_oversize?: number;
  undersize?: number;
  fragments?: number;
  jabbers?: number;
  collisions?: number;
  crc_alignments?: number;
  l3packets?: number;
}

export interface FortigateManagedSwitch {
  name?: string;
  vdom?: string;
  serial?: string;
  /** switch-id alias (e.g. "Switch03"); also the /health key on 7.4+. */
  switch_id?: string;
  /** CMDB description. */
  description?: string;
  /** /health map key, as a last-resort label. */
  health_alias?: string;
  os_version?: string;
  status?: 'Connected' | 'Authorized' | 'Discovered' | string;
  state?: string;
  max_poe_budget?: number;
  /** IP of the FortiGate that manages this switch (FortiOS field). */
  connecting_from?: string;
  /** Name of the FortiGate interface holding the FortiLink (e.g. "fortilink").
   *  Used for topology to identify FortiGate-side endpoint of the uplink. */
  fgt_peer_intf_name?: string;
  /** Human-readable join timestamp from FortiOS (when `join_time_raw` absent). */
  join_time?: string;
  /** Unix epoch seconds when the switch joined (preferred over `join_time`). */
  join_time_raw?: number;
  // --- managed-switch/health (per-switch summary, merged by serial) ---
  /** CPU utilization percent (health summary.cpu.value). */
  cpu_usage?: number;
  /** Memory utilization percent (health summary.memory.value). */
  mem_usage?: number;
  /** Temperature in Celsius (health summary.temperature.value). */
  temperature?: number;
  /** Uptime in seconds (health summary.uptime.value). */
  uptime?: number;
  /** Fan status string, e.g. "OK" (health summary.fan.fan.value). */
  fan_status?: string;
  /** Overall health string, e.g. "good" (health summary.overall). */
  overall_health?: string;
  ports?: FortigateManagedSwitchPort[];
}

// =============================================================================
// wifi/managed_ap + wifi/ap_status
// =============================================================================
//
// FortiOS returns `radio[]` with bandwidth_rx/tx and tx_retries_percent;
// normalizeManagedApRadios maps into the `radios` / bw_* shape below.
//
export interface FortigateManagedAp {
  vdom?: string;
  wtp_id?: string;
  name?: string;
  serial?: string;
  model?: string;
  os_version?: string;
  status?: 'connected' | 'down' | 'rebooted' | string;
  /** FortiGate interface through which this AP is connected (e.g. "internal3").
   *  Used for topology to identify the FortiGate-side uplink port. */
  connecting_intf?: string;
  /** AP's reachable IP from the FortiGate's perspective. */
  connecting_from?: string;
  cpu_usage?: number;
  mem_free?: number;
  mem_used?: number;
  mem_total?: number;
  radio_count?: number;
  radios?: Array<{
    radio_id?: number;
    bw_rx?: number;
    bw_tx?: number;
    tx_retries?: number;
    tx_discards?: number;
  }>;
}

// =============================================================================
// system/sensor-info -- probe: system_sensor_info.go
// =============================================================================
//
// Sensor: { id, name, type ('temperature'|'fan'|'voltage'|'power'),
//           value, alarm (bool),
//           thresholds: { lower_non_recoverable?, lower_critical?,
//                         lower_non_critical?, upper_non_critical?,
//                         upper_critical?, upper_non_recoverable? } }
//
export interface FortigateSensorThresholds {
  lower_non_recoverable?: number;
  lower_critical?: number;
  lower_non_critical?: number;
  upper_non_critical?: number;
  upper_critical?: number;
  upper_non_recoverable?: number;
}

export interface FortigateSensor {
  id?: string;
  name?: string;
  type?: 'temperature' | 'fan' | 'voltage' | 'power' | string;
  value?: number;
  alarm?: boolean;
  thresholds?: FortigateSensorThresholds;
}

// =============================================================================
// system/ntp/status -- probe: system_ntp_status.go
// =============================================================================
//
// Live: results: { ntpsync, server, synchronized,
//                  ntp_server: [{addr_type, ip, ntp_server, reachable,
//                                selected (0|1), status, stratum, vrf}] }
//
// FortiOS uses `ntp_server` as the array key (NOT `servers`).
//
export interface FortigateNtpServerEntry {
  addr_type?: number;
  ip?: string;
  ntp_server?: string;
  reachable?: boolean;
  selected?: number | boolean;
  status?: 'synced' | 'ok' | 'unreachable' | string;
  stratum?: number;
  vrf?: number;
}

export interface FortigateNtpStatus {
  vdom?: string;
  ntpsync?: boolean;
  synchronized?: boolean;
  /** Default server name configured on the device. */
  server?: string;
  ntp_server?: FortigateNtpServerEntry[];
}

// =============================================================================
// system/time -- live snapshot
// =============================================================================
export interface FortigateSystemTime {
  iso?: string;
  /** Epoch seconds (FortiOS `results.time`) or ISO string on some builds. */
  time?: string | number;
  ntpserver?: string;
  ntpsync?: boolean;
}

// =============================================================================
// system/available-certificates -- probe: system_available_certificates.go
// =============================================================================
export interface FortigateCertificate {
  vdom?: string;
  name?: string;
  source?: 'factory' | 'user' | string;
  type?: 'local-ca' | 'local-cer' | string;
  status?: 'valid' | 'expired' | 'pending' | string;
  subject?: string;
  issuer?: string;
  is_default?: boolean;
  is_ssl_inspection?: boolean;
  /** Unix epoch seconds. */
  valid_from?: number;
  /** Unix epoch seconds. */
  valid_to?: number;
}

// =============================================================================
// license/status/select -- probe: license_status.go
// =============================================================================
//
// Live: results: { antispam: {status, type, expires, expires_iso},
//                  antivirus: {...}, forticare: {status, service: [...]},
//                  fortiguard: {...}, fortitoken: {...}, ips: {...},
//                  vdom: {status, vdoms_used, vdoms_max, vdoms_can_be_added},
//                  webfilter: {...}, ... }
//
// Object-map keyed by license type; we extract entries we care about.
//
export interface FortigateLicenseEntry {
  status?: 'valid' | 'expired' | 'pending' | string;
  type?: 'subscription' | 'trial' | string;
  /** Unix epoch seconds. */
  expires?: number;
  expires_iso?: string;
}

export interface FortigateVdomLicense {
  status?: string;
  vdoms_used?: number;
  vdoms_max?: number;
  vdoms_can_be_added?: number;
}

export interface FortigateLicenseStatus {
  antispam?: FortigateLicenseEntry;
  antivirus?: FortigateLicenseEntry;
  forticare?: { status?: string; service?: Array<{ name?: string; status?: string }> };
  fortiguard?: FortigateLicenseEntry;
  fortitoken?: FortigateLicenseEntry;
  industrial_db?: FortigateLicenseEntry;
  internet_service_db?: FortigateLicenseEntry;
  ips?: FortigateLicenseEntry;
  mobile_malware?: FortigateLicenseEntry;
  outbreak_prevention?: FortigateLicenseEntry;
  support?: FortigateLicenseEntry;
  vdom?: FortigateVdomLicense;
  webfilter?: FortigateLicenseEntry;
  /** Catch-all for additional license types in future FortiOS releases. */
  [key: string]: unknown;
}

// =============================================================================
// system/central-management/status, system/fortimanager/status, log/fortianalyzer
// =============================================================================
// system/central-management/status -- probe: system_central_management.go
// =============================================================================
//
// Live results (flat): mode, server, status (down|up|handshake),
// registration_status, mgmt_ip, mgmt_port, sn, pending_fortimanager.
//
export interface FortigateCentralManagement {
  mode?: 'normal' | 'backup' | string;
  server?: string;
  /** FortiOS field `status` — connection to central management server. */
  connection_status?: 'down' | 'up' | 'handshake' | string;
  registration_status?: string;
  mgmt_ip?: string;
  mgmt_port?: number;
  sn?: string;
  pending_fortimanager?: string;
}

export interface FortigateFortimanagerStatus {
  vdom?: string;
  connection_status?: string;
  fortimanager_ip?: string;
  fortimanager_serial?: string;
  registered_with_fortimanager?: boolean;
  registration_status?: string;
}

export interface FortigateFortianalyzer {
  vdom?: string;
  adom_name?: string;
  connection?: 'allow' | 'deny' | string;
  device?: string;
  registration?: 'registered' | 'unregistered' | string;
  received?: number;
  disk?: Record<string, number>;
  log?: { rx?: boolean; tx?: boolean };
  ips?: { rx?: boolean; tx?: boolean };
  dlp?: { rx?: boolean; tx?: boolean };
  quar?: { rx?: boolean; tx?: boolean };
  license?: Record<string, unknown>;
}

// =============================================================================
// web-ui/state -- live snapshot
// =============================================================================
export interface FortigateWebUiState {
  config_revision?: number;
  config_revisions_enabled?: boolean;
  logged_in_user?: string;
  max_history_revisions?: number;
  conserve_mode?: boolean;
  ui?: {
    fortigate_management_mode?: string;
    language?: string;
    theme?: string;
  };
}

// =============================================================================
// system/performance/status -- probe: system_performance_status.go
// =============================================================================
//
// Single envelope. CPU values are in PERCENTS (0..100); mem values in KB.
// Authoritative for global CPU/mem.
//
export interface FortigatePerformanceCpuCore {
  user?: number;
  system?: number;
  nice?: number;
  idle?: number;
  iowait?: number;
}

export interface FortigatePerformanceStatus {
  cpu?: FortigatePerformanceCpuCore & {
    cores?: FortigatePerformanceCpuCore[];
  };
  mem?: {
    total?: number;
    used?: number;
    free?: number;
    freeable?: number;
  };
}

// =============================================================================
// system/resource/usage -- probe: system_resources_usage.go
// =============================================================================
//
// Each metric is an array of rolling samples; index 0 = average over all cores
// (per probe), trailing entries = per-core. With `interval=1-min` recent
// firmwares emit 60 samples (one per second) -- we treat the LAST entry as
// "newest". Non-CPU metrics (mem, session, session6, setuprate, pktrate, disk,
// npu_session) typically have a single entry array.
//
export type FortigateResourceSample = { current?: number };

export interface FortigateResourceUsage {
  vdom?: string;
  cpu?: FortigateResourceSample[];
  mem?: FortigateResourceSample[];
  session?: FortigateResourceSample[];
  session6?: FortigateResourceSample[];
  setuprate?: FortigateResourceSample[];
  pktrate?: FortigateResourceSample[];
  disk?: FortigateResourceSample[];
  npu_session?: FortigateResourceSample[];
}

// =============================================================================
// system/vdom-resource -- DUAL FORMAT
// =============================================================================
//
// FORMAT A (probe testdata, real FortiOS):
//   results: { cpu, memory, setup_rate, is_deletable,
//              session: { current_usage, usage_percent, custom_max,
//                         min_custom_value, max_custom_value, guaranteed,
//                         min_guaranteed_value, max_guaranteed_value,
//                         global_max, id },
//              "ipsec-phase1": {...}, "firewall-policy": {...}, ... }
//
// FORMAT B (our simulator):
//   results: [{ name: 'session', current_usage, custom_max, global_max,
//               guaranteed, usage_ratio }, ...]
//
// We accept both at parse time and project into a single normalized shape.
//
export interface FortigateVdomResourceObject {
  current_usage?: number;
  /** Format A field. */
  usage_percent?: number;
  /** Format B field. */
  usage_ratio?: number;
  custom_max?: number;
  global_max?: number;
  guaranteed?: number;
  id?: number;
}

export interface FortigateVdomResources {
  vdom: string;
  /** Format A only -- per-vdom CPU% (0..100). */
  cpu?: number;
  /** Format A only -- per-vdom memory% (0..100). */
  memory?: number;
  /** Format A only -- per-vdom setup-rate. */
  setup_rate?: number;
  is_deletable?: boolean;
  /** Object-resources keyed by name (`session`, `ipsec-phase1`, `firewall-policy`, ...). */
  objects: Record<string, FortigateVdomResourceObject>;
}

// =============================================================================
// Aggregated payload returned by FortigateCollector.collectAll()
// =============================================================================
//
// Every processor reads from this single shape so MetricsAggregator can drive
// all four phases without re-fetching.
//
export interface FortigateFetchedData {
  systemStatus: FortigateSystemStatus | null;
  haConfig: FortigateHaConfig | null;
  globalConfig: FortigateGlobalConfig | null;
  vdoms: FortigateVdom[];
  capabilities: FortigateCapabilities;
  interfaces: FortigateInterface[];
  /** CMDB config keyed by `${vdom}:${name}`; empty when cmdb endpoint unavailable. */
  interfaceConfigs: Map<string, FortigateInterfaceConfig>;
  cmdbInterfaceAvailable: boolean;
  systemFirmware: FortigateSystemFirmware | null;
  transceivers: FortigateTransceiver[];
  vpnIpsec: FortigateIpsecTunnel[];
  vpnSsl: FortigateSslVpnSession[];
  vpnSslStats: FortigateSslVpnStats[];
  sdwan: FortigateSdwanHealthCheck[];
  linkMonitor: FortigateLinkMonitor[];
  bgpNeighbors: FortigateBgpNeighbor[];
  ospfNeighbors: FortigateOspfNeighbor[];
  ha: FortigateHaMember[];
  haPeer: FortigateHaPeer[];
  haChecksums: FortigateHaChecksum[];
  managedSwitches: FortigateManagedSwitch[];
  managedAps: FortigateManagedAp[];
  sensors: FortigateSensor[];
  ntp: FortigateNtpStatus[];
  systemTime: FortigateSystemTime | null;
  certificates: FortigateCertificate[];
  licenses: FortigateLicenseStatus | null;
  centralManagement: FortigateCentralManagement | null;
  fortimanager: FortigateFortimanagerStatus[];
  fortianalyzer: FortigateFortianalyzer[];
  webUiState: FortigateWebUiState | null;
  resourceUsageGlobal: FortigateResourceUsage | null;
  performanceStatus: FortigatePerformanceStatus | null;
  resourceUsagePerVdom: Map<string, FortigateResourceUsage>;
  vdomResources: FortigateVdomResources[];
  /** Wall-clock when the fetch started (used for all metric timestamps). */
  fetchTimestamp: number;
}

// =============================================================================
// Saved blob (between fetch cycles)
// =============================================================================
//
// Persisted across fetches via /api/microservice/saved-data. Used to
// preserve sub-item identities and labels for items that disappear from
// the API briefly (e.g. transient interface flap).
//
export interface FortigateSavedSubItem {
  item_id: string;
  label: string;
  subsystem: string;
}

/**
 * Per-fetch counter snapshot used by `CounterStateManager` to compute rates
 * (delta / dt) for cumulative byte / packet counters that FortiOS API
 * exposes only in absolute form. `timestamp` is unix seconds of the fetch
 * that produced these counter values.
 */
export interface FortigateCounterSnapshot {
  timestamp: number;
  values: { [itemId: string]: { [metric: string]: number } };
}

/** Cached working API path per operation id (C2 /select fallback). */
export type FortigateEndpointVariants = Record<string, string>;

export interface FortigateSavedData {
  subItems: FortigateSavedSubItem[];
  counters?: FortigateCounterSnapshot;
  endpointVariants?: FortigateEndpointVariants;
}
