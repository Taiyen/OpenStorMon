import { RequestMethod } from '@xormon/request/request.builder';

export interface MorpheusProps {
  hostcfg_id: string;
  hostalias: string;
  host: string;
  apiPort: number;
  apiUsername: string;
  apiPassword: string;
  microservice: string;
  hw_type?: string;
  debug: string;
}

export interface TaskInfo {
  jwt: string;
  task: string;
  data: MorpheusProps;
}

export type MorpheusSchemaEndpoint = {
  url: string;
  method: RequestMethod;
  paginated: boolean;
  rootKey?: string;
  parentParam?: string;
};

export type MorpheusSchemaMapping = Record<string, MorpheusSchemaEndpoint>;

/** Minimal API shapes used by processors (fields optional for forward compatibility). */
export interface MorpheusZone {
  id: number;
  uuid?: string;
  externalId?: string;
  name?: string;
  code?: string;
  zoneType?: { name?: string; code?: string } | string;
  enabled?: boolean;
  status?: string;
  statusMessage?: string;
  statusDate?: string;
  regionCode?: string;
  visibility?: string;
  location?: string;
  domain?: { id?: number; name?: string };
  // Lifecycle / sync
  lastSync?: string;
  lastSyncDuration?: number;
  nextRunDate?: string;
  // Costing
  costStatus?: string;
  costStatusDate?: string;
  costLastSync?: string;
  costingMode?: string;
  // Policy
  inventoryLevel?: string;
  agentMode?: string;
  securityMode?: string;
  autoRecoverPowerState?: boolean | string;
  scalePriority?: number | string;
  // Tenancy
  account?: { id?: number; name?: string };
  owner?: { id?: number; username?: string; name?: string };
  // Timestamps
  dateCreated?: string;
  lastUpdated?: string;
  stats?: {
    serverCounts?: {
      all?: number;
      host?: number;
      hypervisor?: number;
      containerHost?: number;
      vm?: number;
      baremetal?: number;
      unmanaged?: number;
    };
    serverCount?: number;
  };
}

export interface MorpheusResourcePool {
  id: number;
  uuid?: string;
  name?: string;
  type?: string;
  status?: string;
  active?: boolean;
  defaultPool?: boolean;
}

export interface MorpheusCluster {
  id: number;
  uuid?: string;
  name?: string;
  type?: { id?: number; name?: string; code?: string } | string;
  status?: string;
  statusMessage?: string;
  layout?: { name?: string } | string;
  zone?: { id?: number; name?: string; zoneType?: { name?: string; code?: string } | string };
  servers?: Array<{ id: number; uuid?: string; name?: string }>;
  workerStats?: MorpheusWorkerStats;
  // Identity / scope
  visibility?: string;
  managed?: boolean;
  provisionComplete?: boolean;
  inventoryLevel?: string;
  description?: string;
  // Tenancy
  account?: { id?: number; name?: string };
  owner?: { id?: number; username?: string; name?: string };
  createdBy?: { id?: number; username?: string; name?: string };
  // Lifecycle
  lastSync?: string;
  lastUpdated?: string;
  dateCreated?: string;
}

export interface MorpheusWorkerStats {
  cpuUsage?: number;
  cpuUsagePeak?: number;
  cpuUsageAvg?: number;
  usedCpu?: number;
  usedMemory?: number;
  maxMemory?: number;
  reservedMemory?: number;
  hostReservedMemory?: number;
  usedStorage?: number;
  maxStorage?: number;
}

export interface MorpheusServer {
  id: number;
  uuid?: string;
  externalId?: string;
  externalName?: string;
  name?: string;
  displayName?: string;
  hostname?: string;
  externalIp?: string;
  internalIp?: string;
  sshHost?: string;
  sshPort?: number | string;
  osType?: string;
  platform?: string;
  platformVersion?: string;
  maxCores?: number;
  maxSockets?: number;
  coresPerSocket?: number;
  maxMemory?: number;
  maxStorage?: number;
  powerState?: string;
  status?: string;
  statusMessage?: string;
  statusDate?: string;
  errorMessage?: string;
  maintenanceMode?: boolean | string;
  agentInstalled?: boolean;
  agentVersion?: string;
  lastAgentUpdate?: string;
  // Hardware / boot security
  hardwareCpuModel?: string;
  hardwareCpuFrequency?: string | number;
  hardwareProductVendor?: string;
  hardwareProductName?: string;
  uefi?: boolean | string;
  secureBoot?: boolean | string;
  tpm?: boolean | string;
  // Membership
  computeServerType?: { code?: string; name?: string };
  serverGroupMemberStatus?: string;
  plan?: { id?: number; name?: string; code?: string } | string;
  // References
  account?: { id?: number; name?: string };
  owner?: { id?: number; username?: string; name?: string };
  zone?: { id?: number; name?: string; zoneType?: { name?: string; code?: string } | string };
  parentServer?: { id?: number };
  // Timestamps
  dateCreated?: string;
  lastUpdated?: string;
  interfaces?: Array<{
    id?: number;
    uuid?: string;
    name?: string;
    displayName?: string;
    ipAddress?: string;
    macAddress?: string;
    publicIpAddress?: string;
    active?: boolean;
    primaryInterface?: boolean;
    type?: { code?: string; name?: string } | string;
    network?: { id?: number; name?: string };
  }>;
  stats?: Record<string, number | undefined>;
  volumes?: MorpheusVolume[];
}

export interface MorpheusInstance {
  id: number;
  uuid?: string;
  name?: string;
  displayName?: string;
  tenant?: { id?: number; name?: string };
  environment?: string;
  layout?: { id?: number; name?: string; provisionTypeCode?: string } | string;
  connectionInfo?: Array<{ ip?: string | null; port?: number | null }>;
  lastUpdated?: string;
  instanceType?: { name?: string } | string;
  status?: string;
  statusMessage?: string;
  errorMessage?: string;
  plan?: { name?: string } | string;
  group?: { name?: string };
  cloud?: { id?: number; name?: string; type?: string };
  cluster?: { id?: number; name?: string };
  servers?: number[] | { id: number }[];
  config?: { kvmHostId?: number; resourcePoolId?: string };
  containerDetails?: Array<{
    /** Container-level stats (userCpuUsage, systemCpuUsage, cacheMemory, IOPS, ...) */
    stats?: {
      userCpuUsage?: number;
      systemCpuUsage?: number;
      cacheMemory?: number;
      maxMemory?: number;
      usedMemory?: number;
      netTxUsage?: number;
      netRxUsage?: number;
      usedStorage?: number;
      maxStorage?: number;
      readIOPS?: number;
      writeIOPS?: number;
      totalIOPS?: number;
    };
    server?: {
      id?: number;
      uuid?: string;
      externalId?: string;
      name?: string;
      displayName?: string;
      hostname?: string;
      parentServer?: { id?: number };
      status?: string;
      statusMessage?: string;
      errorMessage?: string;
      powerState?: string;
      // Agent / OS
      agentInstalled?: boolean;
      agentVersion?: string;
      guestAgentStatus?: string;
      osType?: string;
      platform?: string;
      platformVersion?: string;
      // Sizing
      maxCores?: number;
      coresPerSocket?: number;
      maxMemory?: number;
      maxStorage?: number;
      // Tenancy
      account?: { id?: number; name?: string };
      owner?: { id?: number; username?: string; name?: string };
      // Lifecycle
      dateCreated?: string;
      lastUpdated?: string;
      stats?: Record<string, number | undefined>;
      volumes?: MorpheusVolume[];
      interfaces?: MorpheusServer['interfaces'];
    };
  }>;
  maxCores?: number;
  maxMemory?: number;
  stats?: MorpheusInstanceStat;
}

/** Stats returned by the bulk /api/instances/stats endpoint (keyed by instance ID string). */
export interface MorpheusInstanceStat {
  usedCpu?: number;
  cpuUsage?: number;
  cpuUsagePeak?: number;
  cpuUsageAvg?: number;
  usedMemory?: number;
  maxMemory?: number;
  usedStorage?: number;
  maxStorage?: number;
}

/** Aggregate payload returned by /api/instances/stats in smaller environments. */
export interface MorpheusInstanceSummaryStat {
  maxCpu?: number;
  maxCores?: number;
  cpuUsageAverage?: number;
  cpuUsagePeak?: number;
  usedMemory?: number;
  maxMemory?: number;
  usedStorage?: number;
  maxStorage?: number;
  running?: number;
  total?: number;
  totalContainers?: number;
}

export interface MorpheusNetwork {
  // Identity
  id: number;
  uniqueId?: string;
  name?: string;
  displayName?: string | null;
  code?: string | null;
  externalId?: string | null;
  internalId?: string | null;
  externalType?: string;
  labels?: string[];

  // Type
  type?: { name?: string } | string;
  category?: string | null;

  // IPv4
  ipv4Enabled?: boolean;
  cidr?: string | null;
  gateway?: string | null;
  netmask?: string | null;
  broadcast?: string | null;
  subnetAddress?: string | null;
  prefixLength?: string | null;
  dnsPrimary?: string | null;
  dnsSecondary?: string | null;

  // IPv6
  ipv6Enabled?: boolean;
  cidrIPv6?: string | null;
  gatewayIPv6?: string | null;
  netmaskIPv6?: string | null;
  dnsPrimaryIPv6?: string | null;
  dnsSecondaryIPv6?: string | null;

  // DHCP
  dhcpServer?: boolean;
  dhcpIp?: string | null;
  dhcpServerIPv6?: boolean;

  // Switching / Bridging
  vlanId?: number | null;
  vswitchName?: string | null;
  bridgeName?: string | null;
  bridgeInterface?: string | null;
  switchId?: string | null;
  fabricId?: string | null;
  interfaceName?: string | null;

  // Status / Policy
  status?: string | null;
  visibility?: string;
  active?: boolean;
  defaultNetwork?: boolean;
  assignPublicIp?: boolean;
  allowStaticOverride?: boolean;
  enableAdmin?: boolean;
  networkRole?: string | null;
  availabilityZone?: string | null;
  searchDomains?: string | null;
  noProxy?: string | null;
  applianceUrlProxyBypass?: boolean;

  // Topology references
  zone?: { id?: number; name?: string };
  zonePool?: { id?: number; name?: string } | null;
  account?: { id?: number; name?: string };
  owner?: { id?: number; username?: string; name?: string };
  refType?: string;
  refId?: number;
  refUrl?: string | null;

  // Nested objects
  pool?: { id?: number; name?: string } | null;
  poolIPv6?: { id?: number; name?: string } | null;
  networkProxy?: { id?: number; name?: string } | null;
  networkDomain?: { id?: number; name?: string } | null;
  // Counters
  subnets?: Array<{ id: number; name?: string }>;

  // Cloud-specific config
  config?: {
    vlanIDs?: string | null;
    connectedGateway?: string;
    subnetIpManagementType?: string;
    subnetIpServerId?: string;
    dhcpRange?: string;
    subnetDhcpServerAddress?: string;
    subnetDhcpLeaseTime?: string;
  };

  // PXE
  tftpServer?: string | null;
  bootFile?: string | null;

  // Tenants
  tenants?: Array<{ id: number; name: string }>;
}

export interface MorpheusVolume {
  id: number;
  uuid?: string;
  externalId?: string | null;
  name?: string;
  displayName?: string | null;
  volumeName?: string | null;
  type?: { name?: string } | string;
  volumeType?: { name?: string; code?: string; displayName?: string } | string | null;
  category?: string;
  deviceName?: string;
  status?: string;
  statusMessage?: string | null;
  refType?: string | null;
  refId?: number | null;
  zone?: { id?: number; name?: string } | null;
  poolId?: number | null;
  poolName?: string | null;
  volumePath?: string | null;
  mountPath?: string | null;
  mountPoint?: string | null;
  usedStorage?: number;
  maxStorage?: number;
  datastore?: { id?: number; uuid?: string; name?: string };
  // IOPS
  configurableIOPS?: boolean | string;
  maxIOPS?: number | string;
  // Disk descriptors
  diskType?: string | null;
  diskMode?: string | null;
  // Source / profile
  source?: string | null;
  sourceId?: number | string | null;
  storageProfile?: { id?: number; name?: string } | null;
  storageServer?: { id?: number; name?: string } | null;
  // Flags
  readOnly?: boolean;
  removable?: boolean;
  active?: boolean;
  online?: boolean;
  isMultiAttach?: boolean;
  rootVolume?: boolean;
  resizeable?: boolean;
  // Identifiers
  unitNumber?: number | string | null;
  wwn?: string | null;
  fiberWwn?: string | null;
  // Kubernetes
  namespace?: string | null;
  claimName?: string | null;
  // Tenancy
  account?: { id?: number; name?: string };
  owner?: { id?: number; username?: string; name?: string };
}

export interface MorpheusDataStore {
  id: number;
  uuid?: string;
  uniqueId?: string;
  externalId?: string;
  externalPath?: string;
  name?: string;
  storageSize?: number;
  freeSpace?: number;
  online?: boolean;
  status?: string;
  statusMessage?: string;
  active?: boolean;
  allowProvision?: boolean;
  allowRead?: boolean;
  allowWrite?: boolean;
  defaultStore?: boolean;
  drsEnabled?: boolean;
  visibility?: string;
  datastoreType?: { code?: string; name?: string };
  config?: Record<string, unknown>;
  locations?: Array<{ id: number; refType?: string; refId?: number; name?: string }>;
  zone?: { id?: number; name?: string };
  refType?: string;
  refId?: number;
}

/** Cached cumulative CPU time counters from the previous fetch (keyed by host item_id). */
export interface MorpheusCpuTimeCache {
  [hostItemId: string]: {
    cpuUserTime: number;
    cpuSystemTime: number;
    cpuIdleTime: number;
    cpuTotalTime: number;
  };
}

/** Shape of the blob persisted via serviceClient.saveData / getData. */
export interface MorpheusSavedData {
  subItems: { item_id: string; label: string; subsystem: string }[];
  cpuTimeCache?: MorpheusCpuTimeCache;
}

export interface MorpheusFetchedData {
  health: Record<string, unknown> | null;
  instanceStats: Record<string, MorpheusInstanceStat> | MorpheusInstanceSummaryStat | null;
  zones: MorpheusZone[];
  zoneResourcePools: Map<number, MorpheusResourcePool[]>;
  clusters: MorpheusCluster[];
  servers: MorpheusServer[];
  instances: MorpheusInstance[];
  instanceDetails: Map<number, MorpheusInstance>;
  networks: MorpheusNetwork[];
  clusterVolumes: Map<number, MorpheusVolume[]>;
  dataStores: MorpheusDataStore[];
}
