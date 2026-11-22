export interface PaloAltoProps {
  hostcfg_id: string;
  hostalias: string;
  microservice: string;
  hw_type?: string;
  debug: string;
  fetch?: string;

  host: string;
  port: number;
  authType?: "api_key" | "credentials";
  apiKey?: string;
  apiUsername?: string;
  apiPassword?: string;
  disabledDomains?: string;
}

export interface TaskInfo {
  jwt: string;
  task: string;
  data: PaloAltoProps;
}

export interface PanOsVersionInfo {
  swVersion: string;
  model: string;
  serial: string;
}

export interface PanOsSystemInfo extends PanOsVersionInfo {
  hostname: string;
  deviceName: string;
  family: string;
  ipAddress: string;
  netmask: string;
  defaultGateway: string;
  macAddress: string;
  uptime: string;
  appVersion: string;
  appReleaseDate?: string;
  threatVersion: string;
  threatReleaseDate?: string;
  avVersion?: string;
  avReleaseDate?: string;
  wildfireVersion?: string;
  wildfireReleaseDate?: string;
  urlFilteringVersion?: string;
  globalProtectClientVersion?: string;
  deviceCertificateStatus?: string;
  advancedRouting?: string;
  platformFamily?: string;
  vmLicense?: string;
  vmCapacityTier?: string;
  vmCores?: string;
  vmMemory?: string;
  multiVsys: string;
  operationalMode: string;
}

export interface PanOsManagementResources {
  cpuUsedPercent?: number;
  memoryUsedPercent?: number;
}

export interface PanOsDataplaneResources {
  name: string;
  slot: string;
  cpuLoadPercent?: number;
  packetBufferPercent?: number;
  packetDescriptorPercent?: number;
  onChipDescriptorPercent?: number;
  flowLookupPercent?: number;
  flowFastpathPercent?: number;
  flowSlowpathPercent?: number;
}

export interface PanOsSessionInfo {
  active?: number;
  maximum?: number;
  tcp?: number;
  udp?: number;
  icmp?: number;
  cps?: number;
  packetRate?: number;
  throughputKbps?: number;
  sslProxy?: number;
  sslDecrypt?: number;
}

export type PanOsInterfaceKind = "physical" | "aggregate" | "vlan" | "tunnel" | string;

export interface PanOsInterface {
  name: string;
  vsys: string;
  zone: string;
  kind: PanOsInterfaceKind;
  state: string;
  stateReason?: string;
  speedMbps?: number;
  /** Fallback denominator for subinterface utilization; not the subinterface's own link speed. */
  parentSpeedMbps?: number;
  duplex: string;
  mac: string;
  ip: string;
  /** Aggregate Ethernet parent for a physical member, for example ae1. */
  aggregateGroup?: string;
  /** Parent of an Ethernet or Aggregate Ethernet subinterface. */
  parentInterface?: string;
}

export interface PanOsInterfaceCounters {
  name: string;
  ibytes?: number;
  obytes?: number;
  ipackets?: number;
  opackets?: number;
  ierrors?: number;
  oerrors?: number;
  idrops?: number;
  odrops?: number;
}

export interface PanOsHaMember {
  role: "local" | "peer";
  serial: string;
  state: string;
  runningSync: string;
}

export interface PanOsHaState {
  mode: string;
  groupId: string;
  members: PanOsHaMember[];
}

export interface PanOsHaPerformance {
  transitions?: number;
  flaps?: number;
  controlPacketsReceived?: number;
  controlPacketsSent?: number;
  controlPacketsDropped?: number;
  controlErrors?: number;
}

export interface PanOsLicenseInfo {
  name: string;
  feature: string;
  expiresAt: string;
  status: string;
}

export interface PanOsCertificateInfo {
  name: string;
  subject: string;
  expiresAt: string;
  status: string;
}

export interface PanOsHardwareSensor {
  name: string;
  type: string;
  status: string;
  value?: number;
  unit: string;
  /** Fan tray / power supply: presence and alarm only, no reading; counted in device health, no sensor object. */
  presenceOnly?: boolean;
}

export interface PanOsRoutingSummary {
  total?: number;
  active?: number;
  connected?: number;
  static?: number;
  bgp?: number;
  ospf?: number;
}

export type PanOsRoutingProtocol = "bgp" | "ospf";

export interface PanOsRoutingPeer {
  protocol: PanOsRoutingProtocol;
  name: string;
  vsys: string;
  virtualRouter: string;
  peerAddress: string;
  routerId: string;
  remoteAs?: number;
  state: string;
  establishedSeconds?: number;
  prefixesReceived?: number;
  prefixesAccepted?: number;
  prefixesAdvertised?: number;
  updatesReceived?: number;
  updatesSent?: number;
  flapCount?: number;
}

export interface PanOsTrafficHealth {
  packetsDropped?: number;
  firewallDrops?: number;
  flowDrops?: number;
  resourceDrops?: number;
  otherDrops?: number;
  counters: Array<{
    name: string;
    category: string;
    aspect: string;
    severity: string;
    value: number;
  }>;
}

export interface PanOsNatPool {
  name: string;
  vsys: string;
  used?: number;
  available?: number;
  usedPercent?: number;
}

export interface PanOsLoggingStatus {
  diskUsedPercent?: number;
  logsPerSecond?: number;
  forwardingStatus: string;
  queueDepth?: number;
  forwardingFailures?: number;
  droppedLogs?: number;
  forwardingLatencyMs?: number;
  trafficLogsPerSecond?: number;
  threatLogsPerSecond?: number;
  systemLogsPerSecond?: number;
  configLogsPerSecond?: number;
}

export interface PanOsHaLink {
  name: string;
  localState: string;
  peerState: string;
}

export interface PanOsGlobalProtectStatus {
  gateway: string;
  activeTunnels?: number;
  maximumTunnels?: number;
  usedPercent?: number;
  authenticationFailures?: number;
  currentUsers?: number;
  successfulConnections?: number;
  failedConnections?: number;
  loginEvents?: number;
  logoutEvents?: number;
  ipsecTunnels?: number;
  sslTunnels?: number;
  tunnelSetupMilliseconds?: number;
  clientVersions?: string;
}

export interface PanOsHaReadiness {
  linkMonitoringState: string;
  pathMonitoringState: string;
  stateSynchronizationState: string;
  sessionsSynchronized?: number;
  sessionsPending?: number;
}

export interface PanOsPolicyStatistic {
  name: string;
  vsys: string;
  rulebase: string;
  hitCount?: number;
  /** `rule-hit-count` timestamps, epoch seconds; 0 = never. */
  lastHitAt?: number;
  firstHitAt?: number;
  lastResetAt?: number;
  createdAt?: number;
  modifiedAt?: number;
}

export type PanOsVpnSource = "ike" | "ipsec" | "tunnel";

export interface PanOsVpnTunnel {
  name: string;
  vsys: string;
  state: string;
  tunnelInterface: string;
  peer: string;
  encapsulation: string;
  source: PanOsVpnSource;
  /** Configured IPsec tunnel name when the operational row uses another key. */
  tunnelName?: string;
  /** IKE gateway associated with the configured IPsec tunnel. */
  ikeGateway?: string;
  /** Phase-specific states are kept separate from the tunnel/flow state. */
  ikeState?: string;
  ipsecState?: string;
  counterSamples?: Array<Pick<PanOsVpnTunnel, "name" | "source" | "rxBytes" | "txBytes" | "rxPackets" | "txPackets">>;
  rxBytes?: number;
  txBytes?: number;
  rxPackets?: number;
  txPackets?: number;
  uptimeSeconds?: number;
  rekeys?: number;
  errors?: number;
  drops?: number;
  lastEstablishedAt?: string;
}

export interface PanOsVpnFlow {
  name: string;
  state: string;
  monitor?: string;
  tunnelInterface: string;
}

export interface PanOsVsysConfig {
  name: string;
  displayName: string;
  importedInterfaces: string[];
}

export interface PanOsInterfaceConfig {
  name: string;
  vsys: string;
  kind: "physical" | "aggregate" | "vlan" | "tunnel";
  /** More precise PAN-OS object type. `kind` remains the stable XorMon subsystem mapping. */
  interfaceType?: "physical" | "aggregate" | "subinterface" | "vlan" | "tunnel";
  parentKind?: "physical" | "aggregate";
  ipAddresses: string[];
  ipv6Addresses?: string[];
  mtu?: number;
  comment: string;
  parentInterface: string;
  /** Aggregate Ethernet parent for a physical member, for example ae1. */
  aggregateGroup?: string;
  subinterfaceId?: string;
  vlanTag?: number;
  ipv4Assignment?: "static" | "dhcp" | "pppoe";
  netflowProfile?: string;
  managementProfile?: string;
  configuredLinkState?: string;
  sdwanEnabled?: boolean;
}

export interface PanOsZoneConfig {
  name: string;
  vsys: string;
  interfaces: string[];
}

export interface PanOsVirtualRouterConfig {
  name: string;
  vsys: string;
  interfaces: string[];
}

export interface PanOsIpsecTunnelConfig {
  name: string;
  vsys: string;
  tunnelInterface: string;
  ikeGateways: string[];
  disabled?: boolean;
  monitorEnabled?: boolean;
}

export interface PanOsIkeGatewayConfig {
  name: string;
  vsys: string;
  protocolVersion: string;
  localInterface: string;
}

export interface PanOsMonitorProfileConfig {
  name: string;
  interval?: number;
  threshold?: number;
  action: string;
}

export interface PanOsInventoryIssue {
  resource: string;
  /** VSYS whose resource request failed; `device` identifies unscoped discovery. */
  scope?: string;
  message: string;
  category?: PanOsCompatibilityErrorCategory;
  httpStatus?: number;
  apiCode?: string;
}

export type PanOsCompatibilityErrorCategory =
  | "unsupported"
  | "authentication"
  | "permissions"
  | "transient"
  | "malformed"
  | "unknown";

export type PanOsCapabilityStatus = "supported" | "unsupported" | "denied" | "unknown";

export interface PanOsEndpointCapability {
  status: PanOsCapabilityStatus;
  /** Last working REST resource path or XML operational command. */
  variant?: string;
  apiVersion?: string;
  checkedAt: number;
  errorCategory?: PanOsCompatibilityErrorCategory;
  message?: string;
}

export interface PanOsCompatibilityState {
  panOsVersion?: string;
  restVersion?: string;
  restResources: Record<string, PanOsEndpointCapability>;
  xmlOperations: Record<string, PanOsEndpointCapability>;
}

export interface PanOsConfigurationInventory {
  restVersion: string;
  collectedAt: number;
  /** Last refresh attempt, including partial and failed refreshes. */
  refreshAttemptedAt?: number;
  vsys: PanOsVsysConfig[];
  interfaces: PanOsInterfaceConfig[];
  zones: PanOsZoneConfig[];
  virtualRouters: PanOsVirtualRouterConfig[];
  ipsecTunnels: PanOsIpsecTunnelConfig[];
  ikeGateways: PanOsIkeGatewayConfig[];
  monitorProfiles: PanOsMonitorProfileConfig[];
  issues?: PanOsInventoryIssue[];
}

export type PanOsCollectionDomain =
  | "management"
  | "dataplane"
  | "sessions"
  | "interfaces"
  | "interfaceCounters"
  | "ha"
  | "haTransitions"
  | "haFlaps"
  | "haControlLink"
  | "vpnIke"
  | "vpnIpsec"
  | "vpnTunnels"
  | "vpnFlow"
  | "licenses"
  | "certificates"
  | "hardware"
  | "routing"
  | "bgpPeers"
  | "ospfPeers"
  | "routingPeers"
  | "trafficHealth"
  | "nat"
  | "logging"
  | "haLinks"
  | "haReadiness"
  | "globalProtect"
  | "policyStatistics"
  | "policyLimit"
  | "inventory";

export interface PanOsCollectionIssue {
  domain: PanOsCollectionDomain;
  message: string;
}

export interface PanOsFetchedData {
  systemInfo: PanOsSystemInfo;
  management?: PanOsManagementResources;
  dataplanes: PanOsDataplaneResources[];
  sessions?: PanOsSessionInfo;
  interfaces: PanOsInterface[];
  interfaceCounters: PanOsInterfaceCounters[];
  ha?: PanOsHaState;
  haPerformance?: PanOsHaPerformance;
  haTransitions?: PanOsHaPerformance;
  haFlaps?: PanOsHaPerformance;
  haControlLink?: PanOsHaPerformance;
  licenses: PanOsLicenseInfo[];
  certificates: PanOsCertificateInfo[];
  hardware: PanOsHardwareSensor[];
  routing?: PanOsRoutingSummary;
  routingPeers: PanOsRoutingPeer[];
  trafficHealth?: PanOsTrafficHealth;
  natPools: PanOsNatPool[];
  logging?: PanOsLoggingStatus;
  haLinks: PanOsHaLink[];
  haReadiness?: PanOsHaReadiness;
  globalProtect: PanOsGlobalProtectStatus[];
  policyStatistics: PanOsPolicyStatistic[];
  vpnTunnels: PanOsVpnTunnel[];
  inventory?: PanOsConfigurationInventory;
  vpnFlows?: PanOsVpnFlow[];
  runtimeCollectedAt?: Partial<Record<PanOsCollectionDomain, number>>;
  issues: PanOsCollectionIssue[];
}

export interface PanOsRuntimeCache {
  interfaces: PanOsInterface[];
  ha?: PanOsHaState;
  haPerformance?: PanOsHaPerformance;
  haTransitions?: PanOsHaPerformance;
  haFlaps?: PanOsHaPerformance;
  haControlLink?: PanOsHaPerformance;
  vpnTunnels: PanOsVpnTunnel[];
  licenses?: PanOsLicenseInfo[];
  certificates?: PanOsCertificateInfo[];
  hardware?: PanOsHardwareSensor[];
  routing?: PanOsRoutingSummary;
  routingPeers?: PanOsRoutingPeer[];
  trafficHealth?: PanOsTrafficHealth;
  natPools?: PanOsNatPool[];
  logging?: PanOsLoggingStatus;
  haLinks?: PanOsHaLink[];
  haReadiness?: PanOsHaReadiness;
  globalProtect?: PanOsGlobalProtectStatus[];
  policyStatistics?: PanOsPolicyStatistic[];
  collectedAt?: Partial<Record<PanOsCollectionDomain, number>>;
}

export interface PanOsCounterSnapshot {
  timestamp: number;
  values: Record<string, Record<string, number>>;
  /** Actual source observation time, needed when cumulative counters are cached. */
  timestamps?: Record<string, Record<string, number>>;
  /** Last derived rates, used for poll-to-poll change indicators such as policy traffic spikes. */
  rates?: Record<string, Record<string, number>>;
}

export interface PanOsHaTrackingMember {
  state: string;
  runningSync: string;
  roleChanges: number;
  activeTransitions: number;
  unavailableSince?: number;
}

export interface PanOsHaTrackingSnapshot {
  timestamp: number;
  activeSerial?: string;
  failovers: number;
  lastFailoverAt?: number;
  members: Record<string, PanOsHaTrackingMember>;
}

export interface PanOsConfigurationTrackingSnapshot {
  timestamp: number;
  fingerprint?: string;
  changes: number;
  lastChangeAt?: number;
}

export interface PaloAltoSavedData {
  subItems?: PaloAltoSavedSubItem[];
  counters?: PanOsCounterSnapshot;
  inventory?: PanOsConfigurationInventory;
  runtime?: PanOsRuntimeCache;
  haTracking?: PanOsHaTrackingSnapshot;
  configurationTracking?: PanOsConfigurationTrackingSnapshot;
  compatibility?: PanOsCompatibilityState;
}

export interface PaloAltoSavedSubItem {
  item_id: string;
  label: string;
  subsystem: string;
}

export interface ConnectionTestResult {
  tcpSuccess: boolean;
  tcpMessage: string;
  apiSuccess: boolean;
  apiMessage: string;
  connectionStatus: "ok" | "error";
  connectionMessage: string;
  version?: PanOsVersionInfo;
  systemInfo?: PanOsSystemInfo;
  errorCategory?: "network" | "authentication" | "permissions" | "api_compatibility" | "unknown";
}
