import { RequestMethod } from '@xormon/request/request.builder';
import type { F5SavedSubItem } from './helpers/Availability';

/**
 * F5 BIG-IP microservice type definitions.
 *
 * This is an initial skeleton: only the iControl REST auth flow and a single
 * read-only probe endpoint (`GET /mgmt/tm/sys/version`) are wired up. Extend
 * `F5Endpoints.ts` with more operation ids as more subsystems are collected.
 */

/**
 * Hostcfg props for an F5 BIG-IP device. Mirrors common/hostcfgs/f5loadbalancer.data.ts
 * (keep in sync - F5loadbalancerProps extends AuthBaseProps: host/protocol/port/
 * username/password). The microservice receives this object from the scheduler
 * in `taskInfo.data` for both `test` and `fetch` tasks.
 */
export interface F5Props {
  hostcfg_id: string;
  hostalias: string;
  microservice: string;
  hw_type?: string;
  debug: string;
  fetch?: string;

  host: string;
  port: number;
  username: string;
  password: string;
  /** 'http' for plain-HTTP test rigs/mocks; defaults to 'https' (BIG-IP management REST is normally TLS-only). */
  protocol?: 'http' | 'https';
}

export interface TaskInfo {
  jwt: string;
  task: string;
  data: F5Props;
}

/** Shared base-URL builder so every caller (ConnectionTester, F5ApiHandler, tasks) agrees on the scheme. */
export function f5BaseUrl(props: Pick<F5Props, 'host' | 'port' | 'protocol'>): string {
  const scheme = props.protocol === 'http' ? 'http' : 'https';
  return `${scheme}://${props.host}:${props.port || 443}`;
}

/** Auth header bag carried across requests once logged in. */
export interface AuthHeaders {
  'X-F5-Auth-Token'?: string;
}

/** Endpoint descriptor used by the api handler / endpoint registry. */
export type F5SchemaEndpoint = {
  url: string;
  method: RequestMethod;
};

export type F5SchemaMapping = Record<string, F5SchemaEndpoint>;

/** Response shape of POST /mgmt/shared/authn/login. */
export interface F5AuthTokenResponse {
  username?: string;
  token?: {
    token: string;
    timeout: number;
    startTime?: string;
    expirationMicros?: number;
  };
}

/**
 * Raw response shape of every F5 `.../stats` endpoint (node, pool, ...):
 * entries keyed by URL -> nestedStats.entries keyed by stat name, each stat
 * leaf either `{value}` (numeric) or `{description}` (string). Verified
 * live against a BIG-IP test rig for both `/mgmt/tm/ltm/node/stats` and
 * `/mgmt/tm/ltm/pool/stats`.
 */
export interface F5StatsEnvelope {
  entries?: Record<
    string,
    {
      nestedStats?: {
        entries?: Record<string, { value?: number; description?: string }>;
      };
    }
  >;
}

/** Normalized LTM node, extracted from F5NodeStatsRaw by F5Collector. */
export interface F5Node {
  /** Node name (last path segment, e.g. "10.0.1.10"). */
  name: string;
  /** Partition path, e.g. "/Common/10.0.1.10" - unique, used for item_id. */
  fullPath: string;
  address: string;
  monitorStatus?: string;
  availabilityState?: string;
  enabledState?: string;
  statusReason?: string;
  /** Gauge: current server-side connections. */
  curConns?: number;
  /** Gauge: historical max server-side connections. */
  maxConns?: number;
  /** Cumulative counter, rate-converted by NodeProcessor via CounterStateManager. */
  bitsIn?: number;
  /** Cumulative counter, rate-converted by NodeProcessor via CounterStateManager. */
  bitsOut?: number;
  /** Cumulative counter (total connections since counter reset), rate-converted to connection_rate. */
  totConns?: number;
  /** Cumulative counter, rate-converted by NodeProcessor via CounterStateManager. */
  pktsIn?: number;
  /** Cumulative counter, rate-converted by NodeProcessor via CounterStateManager. */
  pktsOut?: number;
  /** Configured max connections (0 = unlimited), from /mgmt/tm/ltm/node config. */
  connectionLimit?: number;
  dynamicRatio?: number;
  /** Assigned monitor name (e.g. "default"), distinct from `monitorStatus` (the health state). */
  monitor?: string;
  ratio?: number;
}

/** Raw response shape of GET /mgmt/tm/ltm/node (config, no stats). */
export interface F5NodeListRaw {
  items?: Array<{
    name?: string;
    partition?: string;
    fullPath?: string;
    connectionLimit?: number;
    dynamicRatio?: number;
    monitor?: string;
    ratio?: number;
  }>;
}

/** Raw response shape of GET /mgmt/tm/ltm/pool (config, no stats). */
export interface F5PoolListRaw {
  items?: Array<{
    name?: string;
    partition?: string;
    fullPath?: string;
    loadBalancingMode?: string;
    monitor?: string;
    allowNat?: string;
    allowSnat?: string;
    minActiveMembers?: number;
    serviceDownAction?: string;
    slowRampTime?: number;
  }>;
}

/** Normalized LTM pool, merged from F5PoolListRaw (config) + F5StatsEnvelope (stats) by F5Collector. */
export interface F5Pool {
  /** Pool name (last path segment, e.g. "pool_web"). */
  name: string;
  /** Partition path, e.g. "/Common/pool_web" - unique, used for item_id and the per-pool members URL. */
  fullPath: string;
  loadBalancingMode?: string;
  monitor?: string;
  allowNat?: string;
  allowSnat?: string;
  minActiveMembers?: number;
  serviceDownAction?: string;
  slowRampTime?: number;
  availabilityState?: string;
  enabledState?: string;
  statusReason?: string;
  /** Gauge: members currently passing their monitor. */
  activeMemberCnt?: number;
  /** Gauge: members available to receive traffic. */
  availableMemberCnt?: number;
  /** Gauge: total configured members. */
  memberCnt?: number;
  /** Gauge: current server-side connections. */
  curConns?: number;
  /** Gauge: historical max server-side connections. */
  maxConns?: number;
  /** Cumulative counter, rate-converted by PoolProcessor via CounterStateManager. */
  bitsIn?: number;
  /** Cumulative counter, rate-converted by PoolProcessor via CounterStateManager. */
  bitsOut?: number;
  /** Cumulative counter (total connections since counter reset), rate-converted to connection_rate. */
  totConns?: number;
  /** Cumulative counter, rate-converted by PoolProcessor via CounterStateManager. */
  pktsIn?: number;
  /** Cumulative counter, rate-converted by PoolProcessor via CounterStateManager. */
  pktsOut?: number;
}

/** Raw response shape of GET /mgmt/tm/ltm/virtual (config, no stats). */
export interface F5VirtualServerListRaw {
  items?: Array<{
    name?: string;
    partition?: string;
    fullPath?: string;
    destination?: string;
    pool?: string;
    enabled?: boolean;
    ipProtocol?: string;
    connectionLimit?: number;
    mask?: string;
    source?: string;
    sourceAddressTranslation?: { type?: string };
    translateAddress?: string;
    translatePort?: string;
    vsIndex?: number;
    /** Whether `vlans` is an allow-list (true) or a deny-list (false) - mutually exclusive. */
    vlansEnabled?: boolean;
    vlansDisabled?: boolean;
    /** fullPath VLAN names this VS is restricted to/from, e.g. ["/Common/vlan_external"]. */
    vlans?: string[];
  }>;
}

/**
 * Normalized LTM virtual server (VIP), merged from F5VirtualServerListRaw
 * (config) + F5StatsEnvelope (stats, `clientside.*` fields - client-facing
 * traffic, as opposed to node/pool's `serverside.*`) by F5Collector.
 */
export interface F5VirtualServer {
  /** Virtual server name (last path segment, e.g. "vs_web_http"). */
  name: string;
  /** Partition path, e.g. "/Common/vs_web_http" - unique, used for item_id. */
  fullPath: string;
  destination?: string;
  /** Pool name this virtual server load-balances to, e.g. "/Common/pool_web". */
  pool?: string;
  enabled?: boolean;
  ipProtocol?: string;
  availabilityState?: string;
  enabledState?: string;
  statusReason?: string;
  /** Gauge: current client-side connections. */
  curConns?: number;
  /** Gauge: historical max client-side connections. */
  maxConns?: number;
  /** Cumulative counter, rate-converted by VirtualServerProcessor via CounterStateManager. */
  bitsIn?: number;
  /** Cumulative counter, rate-converted by VirtualServerProcessor via CounterStateManager. */
  bitsOut?: number;
  /** Cumulative counter (total connections since counter reset), rate-converted to connection_rate. */
  totConns?: number;
  mask?: string;
  source?: string;
  /** e.g. "automap" - from config `sourceAddressTranslation.type`. */
  sourceAddressTranslationType?: string;
  translateAddress?: string;
  translatePort?: string;
  connectionLimit?: number;
  vsIndex?: number;
  /** e.g. "not-activated" - from the stats envelope, not the config list. */
  syncookieStatus?: string;
  /** Cumulative counter, rate-converted by VirtualServerProcessor via CounterStateManager. */
  pktsIn?: number;
  /** Cumulative counter, rate-converted by VirtualServerProcessor via CounterStateManager. */
  pktsOut?: number;
  /** Shortest client-side connection duration as reported by the stats (assumed seconds, see F5_CONN_DURATION_TO_MS). */
  connDurationMin?: number;
  /** Longest client-side connection duration as reported by the stats (assumed seconds, see F5_CONN_DURATION_TO_MS). */
  connDurationMax?: number;
  /** Mean client-side connection duration as reported by the stats (assumed seconds, see F5_CONN_DURATION_TO_MS). */
  connDurationMean?: number;
  /** Whether `vlans` is an allow-list (true) or a deny-list (false) - mutually exclusive. */
  vlansEnabled?: boolean;
  vlansDisabled?: boolean;
  /** fullPath VLAN names this VS is restricted to/from, e.g. ["/Common/vlan_external"]. */
  vlans?: string[];
}

/**
 * Raw response shape of GET /mgmt/tm/ltm/virtual-address (config, no stats).
 * A virtual-address is the VIP IP on its own, port-less - one virtual-address
 * can be shared by several virtual servers (e.g. http+https on the same IP).
 */
export interface F5VirtualAddressListRaw {
  items?: Array<{
    name?: string;
    partition?: string;
    fullPath?: string;
    address?: string;
    mask?: string;
    arp?: string;
    icmpEcho?: string;
    routeAdvertisement?: string;
    floating?: string;
    connectionLimit?: number;
    trafficGroup?: string;
    enabled?: boolean;
    autoDelete?: boolean;
  }>;
}

/** Normalized LTM virtual address, from F5VirtualAddressListRaw - no stats endpoint exists for this object. */
export interface F5VirtualAddress {
  /** Virtual address name (last path segment, e.g. "vs_web_http_address"). */
  name: string;
  /** Partition path, e.g. "/Common/vs_web_http_address" - unique, used for item_id. */
  fullPath: string;
  address?: string;
  mask?: string;
  arp?: string;
  icmpEcho?: string;
  routeAdvertisement?: string;
  /** "enabled"/"disabled" - floating (HA) vs. non-floating. */
  floating?: string;
  connectionLimit?: number;
  trafficGroup?: string;
  enabled?: boolean;
  autoDelete?: boolean;
}

/** Raw response shape of GET /mgmt/tm/ltm/pool/<pool>/members (config, no stats). */
export interface F5PoolMemberListRaw {
  items?: Array<{
    name?: string;
    partition?: string;
    fullPath?: string;
    connectionLimit?: number;
    dynamicRatio?: number;
    ephemeral?: string;
    logging?: string;
    monitor?: string;
    priorityGroup?: number;
    ratio?: number;
    session?: string;
    state?: string;
  }>;
}

/**
 * Normalized pool member (a node participating in a specific pool, on a
 * specific port), merged from `GET /mgmt/tm/ltm/pool/<pool>/members` (config)
 * + `GET /mgmt/tm/ltm/pool/<pool fullPath as ~Common~name>/members/stats`
 * (one call per pool for each, issued after pools are known - see
 * F5Collector). Stats use the same envelope as node/pool stats,
 * `serverside.*` fields (member serves the pool's backend side).
 * Verified live.
 */
export interface F5PoolMember {
  /** e.g. "10.0.1.10:80" (address:port, last path segment). */
  name: string;
  /** Partition path, e.g. "/Common/10.0.1.10:80". */
  fullPath: string;
  poolName: string;
  /** Owning pool's partition path - with `fullPath` the unique key of the member. */
  poolFullPath: string;
  address?: string;
  port?: number;
  nodeName?: string;
  monitorStatus?: string;
  sessionStatus?: string;
  availabilityState?: string;
  enabledState?: string;
  statusReason?: string;
  /** Gauge: current server-side connections. */
  curConns?: number;
  /** Gauge: historical max server-side connections. */
  maxConns?: number;
  /** Cumulative counter, rate-converted by PoolMemberProcessor via CounterStateManager. */
  bitsIn?: number;
  /** Cumulative counter, rate-converted by PoolMemberProcessor via CounterStateManager. */
  bitsOut?: number;
  /** Cumulative counter (total connections since counter reset), rate-converted to connection_rate. */
  totConns?: number;
  connectionLimit?: number;
  dynamicRatio?: number;
  /** "true"/"false" - config already sends it as a string. */
  ephemeral?: string;
  /** "enabled"/"disabled". */
  logging?: string;
  /** Assigned monitor name (e.g. "default"), distinct from `monitorStatus` (the health state). */
  monitor?: string;
  priorityGroup?: number;
  ratio?: number;
  /** Admin state, e.g. "user-enabled" - distinct from `sessionStatus` (also admin state, from stats). */
  session?: string;
  /** e.g. "up" - distinct from `monitorStatus` (also health state, from stats). */
  state?: string;
}

/**
 * Raw response shape of GET /mgmt/tm/sys/cpu: one entry per core, keyed by
 * `.../sys/cpu/<id>`. Verified live - fields are `fiveSec`/`oneMin`/
 * `fiveMin` averages of Idle/System/User (percent, roughly summing to 100).
 */
export interface F5CpuRaw {
  entries?: Record<
    string,
    {
      nestedStats?: {
        entries?: Record<string, { value?: number }>;
      };
    }
  >;
}

/** Normalized CPU core, extracted from F5CpuRaw by F5Collector. */
export interface F5CpuCore {
  index: number;
  /** Busy percent (user + system). */
  usage?: number;
  user?: number;
  system?: number;
  /** Derived (100 - user - system), not F5's raw fiveMinAvgIdle - see F5Collector.normalizeCpuCores. */
  idle?: number;
}

/**
 * Raw response shape of GET /mgmt/tm/sys/memory: a single `memory-usage`
 * entry with byte counts. Verified live.
 */
export interface F5MemoryRaw {
  entries?: Record<
    string,
    {
      nestedStats?: {
        entries?: Record<string, { value?: number; description?: string }>;
      };
    }
  >;
}

/** Normalized memory snapshot, extracted from F5MemoryRaw by F5Collector. */
export interface F5Memory {
  totalBytes: number;
  usedBytes: number;
  freeBytes: number;
  usedPercent: number;
  swapUsedBytes?: number;
  swapFreeBytes?: number;
}

/**
 * Normalized system version info, extracted from GET /mgmt/tm/sys/version
 * (same `entries`/`nestedStats` envelope as F5StatsEnvelope, single entry
 * keyed `.../sys/version/0`, stat leaves are all `{description}` strings -
 * Build/Date/Edition/Product/Title/Version). Verified live.
 */
export interface F5Version {
  product?: string;
  title?: string;
  version?: string;
  build?: string;
  edition?: string;
  date?: string;
}

/** One `entries` map node of a /sys/performance/* response; nests further only in the simulator shape. */
export type F5PerformanceEntries = Record<
  string,
  { value?: number; description?: string; nestedStats?: { entries?: F5PerformanceEntries } }
>;

/**
 * Raw response of the device performance requests. Two shapes:
 *  - real BIG-IP (`/sys/performance/{connections,throughput}/stats?options=detail`, see the
 *    F5 Telemetry Streaming fixtures): `entries['.../throughput/In/stats'].nestedStats.entries`
 *    = `Average` / `Current` / `Max(since <date>)` as `{description: "<number>"}` (raw units,
 *    bits/s for throughput) + one label entry naming the graph, e.g.
 *    `"Throughput(bits)": {description: "In"}`. The same URL repeats for bits and packets
 *    (F5ApiHandler renames the repeats to `<url>#2`).
 *  - F5 simulator (`/sys/performance/all-stats`, `/sys/performance/throughput`): lowercase
 *    `current` / `average` / `max` as `{value: <number>}`, under throughput one level deeper
 *    (`.../throughput/In` -> `Bits In` -> values).
 */
export interface F5PerformanceRaw {
  entries?: F5PerformanceEntries;
}

/**
 * Normalized device-wide connection/throughput performance, merged from
 * `/mgmt/tm/sys/performance/connections` (active Client/Server connections, HTTP requests) and
 * `/mgmt/tm/sys/performance/throughput` (bits In/Out) by F5Collector (simulator: all-stats + throughput).
 * Averages and maxima come from BIG-IP's own performance graphs; `Max` is since the last
 * statistics reset, not for the fetch interval.
 */
export interface F5DevicePerformance {
  clientConnAvg?: number;
  clientConnMax?: number;
  serverConnAvg?: number;
  serverConnMax?: number;
  dataInAvg?: number;
  dataInMax?: number;
  dataOutAvg?: number;
  dataOutMax?: number;
  httpRequestsAvg?: number;
  httpRequestsMax?: number;
}

/**
 * Raw response shape of GET /mgmt/tm/cm/device: a plain `items` list (config
 * object, not a stats envelope), one entry per cluster member. Verified live
 * (single-item, standalone box - `selfDevice: "true"`).
 */
export interface F5CmDeviceRaw {
  items?: Array<{
    hostname?: string;
    managementIp?: string;
    marketingName?: string;
    platformId?: string;
    failoverState?: string;
    selfDevice?: string;
    location?: string;
    /** Chassis serial number (Virtual Edition: its instance id). */
    chassisId?: string;
  }>;
}

/**
 * Normalized cluster/management info for THIS device, extracted from
 * GET /mgmt/tm/cm/device by F5Collector (picks the `selfDevice: "true"` item
 * - `cm/device` lists every HA peer, not just this box). `product`/`version`/
 * `build`/`edition` are also present on this endpoint but intentionally not
 * re-collected here - already sourced from `/sys/version`.
 */
export interface F5CmDevice {
  hostname?: string;
  /** Chassis serial number - maps to the cross-vendor `serial` property. */
  serial?: string;
  managementIp?: string;
  marketingName?: string;
  platformId?: string;
  failoverState?: string;
  /** e.g. "Datacenter A" - maps to the cross-vendor `sysLocation` property. */
  location?: string;
}

/**
 * Normalized HA sync health, extracted from GET /mgmt/tm/cm/sync-status
 * (same `entries`/`nestedStats` envelope as F5Version - single entry, string
 * leaves). `color`/`status`/`summary`/`mode` are top-level description
 * leaves; `details` is documented (f5-ansible-bigip's SyncStatusParameters)
 * as a nested sub-collection of description strings rather than a flat leaf -
 * that specific shape has not been verified on a real BIG-IP yet, so it's
 * extracted defensively (see F5Collector.collectDescriptions).
 */
export interface F5SyncStatus {
  /** e.g. "green" / "yellow" / "red". */
  color?: string;
  /** e.g. "In Sync" / "Changes Pending". */
  status?: string;
  summary?: string;
  /** e.g. "high-availability" / "standalone". */
  mode?: string;
  details?: string[];
}

/** Raw response shape of GET /mgmt/tm/net/interface (config, no stats). */
export interface F5InterfaceListRaw {
  items?: Array<{
    name?: string;
    enabled?: boolean;
    mtu?: number;
    mediaFixed?: string;
    /** e.g. "10000T-FD" - speed+duplex encoded as a string, no separate numeric speed field. */
    mediaActive?: string;
    macAddress?: string;
    lldpAdmin?: string;
    stp?: string;
    /** "enabled" if eligible/configured for LACP aggregation, "not-supported" otherwise (e.g. mgmt). */
    bundle?: string;
  }>;
}

/**
 * Normalized physical interface, merged from F5InterfaceListRaw (config) +
 * F5StatsEnvelope (stats) + trunk membership cross-reference by F5Collector.
 */
export interface F5Interface {
  name: string;
  enabled?: boolean;
  mtu?: number;
  mediaActive?: string;
  /** Parsed from mediaActive, e.g. 10000 for "10000T-FD". */
  speedMbps?: number;
  /** Parsed from mediaActive: "Full" or "Half". */
  duplex?: string;
  macAddress?: string;
  lldpAdmin?: string;
  stp?: string;
  bundle?: string;
  /** Name of the trunk this port is a member of, if any (cross-referenced from trunk.interfaces). */
  trunkName?: string;
  /** From stats: "up" / "down". */
  operationalStatus?: string;
  /** Cumulative counter, rate-converted by PhysicalProcessor via CounterStateManager. */
  bitsIn?: number;
  /** Cumulative counter, rate-converted by PhysicalProcessor via CounterStateManager. */
  bitsOut?: number;
  /** Cumulative counter, rate-converted by PhysicalProcessor via CounterStateManager. */
  pktsIn?: number;
  /** Cumulative counter, rate-converted by PhysicalProcessor via CounterStateManager. */
  pktsOut?: number;
  /** Cumulative counter (combined, not direction-split), rate-converted to "errors". */
  errorsAll?: number;
  /** Cumulative counter (combined, not direction-split), rate-converted to "discards". */
  dropsAll?: number;
}

/** Raw response shape of GET /mgmt/tm/net/trunk (config, no stats). */
export interface F5TrunkListRaw {
  items?: Array<{
    name?: string;
    interfaces?: string[];
    lacp?: string;
    lacpMode?: string;
    distributionHash?: string;
    workingMbrCount?: number;
  }>;
}

/**
 * Normalized LACP trunk (Port Channel), merged from F5TrunkListRaw (config) +
 * F5StatsEnvelope (stats) by F5Collector. `speedMbps` is derived (sum of
 * member physical interfaces' parsed speeds) - the trunk endpoint itself has
 * no speed field.
 */
export interface F5Trunk {
  name: string;
  interfaces?: string[];
  lacp?: string;
  lacpMode?: string;
  distributionHash?: string;
  workingMbrCount?: number;
  speedMbps?: number;
  operationalStatus?: string;
  /** Cumulative counter, rate-converted by PortchannelProcessor via CounterStateManager. */
  bitsIn?: number;
  /** Cumulative counter, rate-converted by PortchannelProcessor via CounterStateManager. */
  bitsOut?: number;
  /** Cumulative counter, rate-converted by PortchannelProcessor via CounterStateManager. */
  pktsIn?: number;
  /** Cumulative counter, rate-converted by PortchannelProcessor via CounterStateManager. */
  pktsOut?: number;
}

/** Raw response shape of GET /mgmt/tm/net/vlan (config, no stats). */
export interface F5VlanListRaw {
  items?: Array<{
    name?: string;
    partition?: string;
    fullPath?: string;
    tag?: number;
    mtu?: number;
  }>;
}

/** Raw response shape of GET /mgmt/tm/net/vlan/<vlan>/interfaces (tagged/untagged member sub-collection). */
export interface F5VlanInterfacesRaw {
  items?: Array<{
    name?: string;
    tagged?: boolean;
  }>;
}

/** Raw response shape of GET /mgmt/tm/net/self (config only - confirmed no /stats endpoint exists). */
export interface F5SelfListRaw {
  items?: Array<{
    name?: string;
    partition?: string;
    fullPath?: string;
    /** CIDR, e.g. "10.10.0.254/24". */
    address?: string;
    /** Owning VLAN's fullPath, e.g. "/Common/vlan_external". */
    vlan?: string;
    trafficGroup?: string;
    allowService?: string;
  }>;
}

/**
 * Normalized VLAN, merged from F5VlanListRaw (config) + F5StatsEnvelope
 * (stats, bits in/out only - no pkts/errors/speed at VLAN level) +
 * per-VLAN tagged-interfaces sub-collection + self-IP list (F5 self-IPs have
 * no independent traffic counters - GET .../net/self/stats 404s - so they're
 * folded into their owning VLAN's config here rather than given their own
 * subsystem) by F5Collector.
 */
export interface F5Vlan {
  name: string;
  /** Partition path, e.g. "/Common/vlan_external" - unique, used for item_id. */
  fullPath: string;
  tag?: number;
  mtu?: number;
  taggedInterfaces?: string[];
  /** "name (address)" strings for every self-IP bound to this VLAN. */
  selfIps?: string[];
  /** Cumulative counter, rate-converted by VlanProcessor via CounterStateManager. */
  bitsIn?: number;
  /** Cumulative counter, rate-converted by VlanProcessor via CounterStateManager. */
  bitsOut?: number;
}

/**
 * Snapshot of every rate-converted counter's raw value, taken during one
 * fetch and persisted via `serviceClient.saveData()` so the next fetch's
 * `CounterStateManager` can diff against it. Mirrors FortiGate's
 * `FortigateCounterSnapshot` exactly.
 */
export interface F5CounterSnapshot {
  timestamp: number;
  values: { [itemId: string]: { [metric: string]: number } };
}

/** Blob persisted/restored via `serviceClient.saveData()`/`getData()` between fetches. */
export interface F5SavedData {
  counters?: F5CounterSnapshot;
  /** Objects of the last run - availability rows when a later run fails. */
  subItems?: F5SavedSubItem[];
}

/** Aggregate bag returned by F5Collector.collectAll(), consumed by MetricsAggregator. */
export interface F5FetchedData {
  nodes: F5Node[];
  pools: F5Pool[];
  poolMembers: F5PoolMember[];
  virtualServers: F5VirtualServer[];
  virtualAddresses: F5VirtualAddress[];
  cpuCores: F5CpuCore[];
  memory: F5Memory | null;
  version: F5Version | null;
  performance: F5DevicePerformance | null;
  cmDevice: F5CmDevice | null;
  syncStatus: F5SyncStatus | null;
  interfaces: F5Interface[];
  trunks: F5Trunk[];
  vlans: F5Vlan[];
}
