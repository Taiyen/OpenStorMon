import type { ServiceLogger } from '../ts-modules/ServiceLogger';
import { F5ApiHandler } from './F5ApiHandler';
import { elapsed, formatBytes, formatDuration } from './helpers/DebugLog';
import type {
  F5CmDevice,
  F5CmDeviceRaw,
  F5CpuCore,
  F5CpuRaw,
  F5DevicePerformance,
  F5FetchedData,
  F5Interface,
  F5InterfaceListRaw,
  F5Memory,
  F5MemoryRaw,
  F5Node,
  F5NodeListRaw,
  F5Pool,
  F5PoolListRaw,
  F5PoolMember,
  F5PoolMemberListRaw,
  F5SelfListRaw,
  F5StatsEnvelope,
  F5SyncStatus,
  F5PerformanceEntries,
  F5PerformanceRaw,
  F5Trunk,
  F5TrunkListRaw,
  F5Version,
  F5VirtualAddress,
  F5VirtualAddressListRaw,
  F5VirtualServer,
  F5VirtualServerListRaw,
  F5Vlan,
  F5VlanInterfacesRaw,
  F5VlanListRaw,
} from './Types';

/** One series of a /sys/performance/* response (F5Collector.parsePerformance). */
interface F5PerformanceStat {
  name: string;
  graph?: string;
  current?: number;
  average?: number;
  max?: number;
}

/**
 * Fetches + normalizes F5 iControl REST data into typed structures, mirroring
 * FortigateCollector's role. F5ApiHandler does no envelope unwrapping (unlike
 * FortiGate's handler), so the `entries`/`nestedStats` -> typed-array parsing
 * happens here.
 */
export class F5Collector {
  /** One-line run summary (requests, failures, objects), set by collectAll(). */
  summary = '';

  constructor(
    private readonly api: F5ApiHandler,
    private readonly logger: ServiceLogger,
  ) {}

  async collectAll(): Promise<F5FetchedData> {
    const started = Date.now();
    const [
      nodeList,
      nodeStats,
      poolList,
      poolStats,
      cpu,
      memory,
      version,
      connections,
      throughput,
      cmDevice,
      virtualServerList,
      virtualServerStats,
      virtualAddressList,
      interfaceList,
      interfaceStats,
      trunkList,
      trunkStats,
      vlanList,
      vlanStats,
      selfList,
      syncStatus,
    ] = await Promise.all([
      this.api.fetchEndpoint<F5NodeListRaw>('nodeList'),
      this.api.fetchEndpoint<F5StatsEnvelope>('nodeStats'),
      this.api.fetchEndpoint<F5PoolListRaw>('poolList'),
      this.api.fetchEndpoint<F5StatsEnvelope>('poolStats'),
      this.api.fetchEndpoint<F5CpuRaw>('cpu'),
      this.api.fetchEndpoint<F5MemoryRaw>('memory'),
      this.api.fetchEndpoint<F5StatsEnvelope>('version'),
      this.api.fetchEndpointWithFallback<F5PerformanceRaw>('performanceConnections', 'performanceAllStatsLegacy'),
      this.api.fetchEndpointWithFallback<F5PerformanceRaw>('performanceThroughput', 'performanceThroughputLegacy'),
      this.api.fetchEndpoint<F5CmDeviceRaw>('cmDevice'),
      this.api.fetchEndpoint<F5VirtualServerListRaw>('virtualServerList'),
      this.api.fetchEndpoint<F5StatsEnvelope>('virtualServerStats'),
      this.api.fetchEndpoint<F5VirtualAddressListRaw>('virtualAddressList'),
      this.api.fetchEndpoint<F5InterfaceListRaw>('interfaceList'),
      this.api.fetchEndpoint<F5StatsEnvelope>('interfaceStats'),
      this.api.fetchEndpoint<F5TrunkListRaw>('trunkList'),
      this.api.fetchEndpoint<F5StatsEnvelope>('trunkStats'),
      this.api.fetchEndpoint<F5VlanListRaw>('vlanList'),
      this.api.fetchEndpoint<F5StatsEnvelope>('vlanStats'),
      this.api.fetchEndpoint<F5SelfListRaw>('selfList'),
      this.api.fetchEndpoint<F5StatsEnvelope>('syncStatus'),
    ]);
    const pools = this.normalizePools(poolList, poolStats);
    const interfaces = this.normalizeInterfaces(interfaceList, interfaceStats, trunkList);
    const data: F5FetchedData = {
      nodes: this.normalizeNodes(nodeList, nodeStats),
      pools,
      poolMembers: await this.collectPoolMembers(pools),
      virtualServers: this.normalizeVirtualServers(virtualServerList, virtualServerStats),
      virtualAddresses: this.normalizeVirtualAddresses(virtualAddressList),
      cpuCores: this.normalizeCpuCores(cpu),
      interfaces,
      trunks: this.normalizeTrunks(trunkList, trunkStats, interfaces),
      vlans: await this.collectVlans(vlanList, vlanStats, selfList),
      memory: this.normalizeMemory(memory),
      version: this.normalizeVersion(version),
      performance: this.normalizeDevicePerformance(connections, throughput),
      cmDevice: this.normalizeCmDevice(cmDevice),
      syncStatus: this.normalizeSyncStatus(syncStatus),
    };
    this.summary = this.describeRun(data, started);
    return data;
  }

  /** Device identity for the connection test (version, self device, sync status) - 3 requests. */
  async collectDeviceInfo(): Promise<Pick<F5FetchedData, 'version' | 'cmDevice' | 'syncStatus'>> {
    const [version, cmDevice, syncStatus] = await Promise.all([
      this.api.fetchEndpoint<F5StatsEnvelope>('version'),
      this.api.fetchEndpoint<F5CmDeviceRaw>('cmDevice'),
      this.api.fetchEndpoint<F5StatsEnvelope>('syncStatus'),
    ]);
    return {
      version: this.normalizeVersion(version),
      cmDevice: this.normalizeCmDevice(cmDevice),
      syncStatus: this.normalizeSyncStatus(syncStatus),
    };
  }

  /** `Collect: 25 requests (1 failed: poolStats), 812.4 KB in 2.1 s; nodes 10, pools 4, …` */
  private describeRun(data: F5FetchedData, started: number): string {
    const { requests, bytes, failed } = this.api.stats;
    const objects = [
      `virtual servers ${data.virtualServers.length}`,
      `virtual addresses ${data.virtualAddresses.length}`,
      `pools ${data.pools.length}`,
      `pool members ${data.poolMembers.length}`,
      `nodes ${data.nodes.length}`,
      `interfaces ${data.interfaces.length}`,
      `trunks ${data.trunks.length}`,
      `vlans ${data.vlans.length}`,
      `cpu cores ${data.cpuCores.length}`,
    ].join(', ');
    return `Collect: ${requests} requests`
      + (failed.length ? ` (${failed.length} failed: ${failed.join(', ')})` : '')
      + `, ${formatBytes(bytes)} in ${formatDuration(elapsed(started))}; ${objects}`
      + (data.version?.version ? `; BIG-IP ${data.version.version}` : '');
  }

  /**
   * Pool members live under a per-pool sub-resource
   * (`/mgmt/tm/ltm/pool/<fullPath as ~Common~name>/members/stats`) - there's
   * no "all pool members" collection endpoint, so this issues one call per
   * pool (concurrently) once the pool names are known from `normalizePools`.
   */
  private async collectPoolMembers(pools: F5Pool[]): Promise<F5PoolMember[]> {
    const [statsResults, configResults] = await Promise.all([
      Promise.all(
        pools.map(pool =>
          this.api.fetchPath<F5StatsEnvelope>(`/mgmt/tm/ltm/pool/${this.toTildePath(pool.fullPath)}/members/stats`),
        ),
      ),
      Promise.all(
        pools.map(pool =>
          this.api.fetchPath<F5PoolMemberListRaw>(`/mgmt/tm/ltm/pool/${this.toTildePath(pool.fullPath)}/members`),
        ),
      ),
    ]);
    const out: F5PoolMember[] = [];
    pools.forEach((pool, i) => {
      out.push(...this.normalizePoolMembers(pool, statsResults[i], configResults[i]));
    });
    return out;
  }

  /** "/Common/pool_web" -> "~Common~pool_web", the iControl REST sub-collection path convention. */
  private toTildePath(fullPath: string): string {
    return fullPath.replace(/\//g, '~');
  }

  /**
   * Same `entries`/`nestedStats` envelope as node/pool stats, `serverside.*`
   * fields, merged with the sibling config-list call (no `/stats` suffix) -
   * both keyed by the member's fullPath ("/Common/10.0.1.10:80").
   */
  private normalizePoolMembers(
    pool: F5Pool,
    raw: F5StatsEnvelope | null,
    configRaw: F5PoolMemberListRaw | null,
  ): F5PoolMember[] {
    const config = this.configByFullPath(configRaw?.items);

    const out: F5PoolMember[] = [];
    if (!raw?.entries) return out;

    for (const [url, entry] of Object.entries(raw.entries)) {
      const stats = entry?.nestedStats?.entries;
      if (!stats) continue;

      const fullPath = this.statsFullPath(url, stats);
      if (!fullPath) {
        this.logger.error(`F5 pool member stats entry with no extractable name: ${url}`);
        continue;
      }

      const cfg = config.get(fullPath);
      out.push({
        name: this.lastPathSegment(fullPath),
        fullPath,
        poolName: pool.name,
        poolFullPath: pool.fullPath,
        address: this.str(stats.addr?.description) || undefined,
        port: stats.port?.value,
        nodeName: this.str(stats.nodeName?.description) || undefined,
        monitorStatus: this.str(stats.monitorStatus?.description) || undefined,
        sessionStatus: this.str(stats.sessionStatus?.description) || undefined,
        availabilityState: this.str(stats['status.availabilityState']?.description) || undefined,
        enabledState: this.str(stats['status.enabledState']?.description) || undefined,
        statusReason: this.str(stats['status.statusReason']?.description) || undefined,
        curConns: stats['serverside.curConns']?.value,
        maxConns: stats['serverside.maxConns']?.value,
        bitsIn: stats['serverside.bitsIn']?.value,
        bitsOut: stats['serverside.bitsOut']?.value,
        totConns: stats['serverside.totConns']?.value,
        connectionLimit: cfg?.connectionLimit,
        dynamicRatio: cfg?.dynamicRatio,
        ephemeral: cfg?.ephemeral,
        logging: cfg?.logging,
        monitor: cfg?.monitor,
        priorityGroup: cfg?.priorityGroup,
        ratio: cfg?.ratio,
        session: cfg?.session,
        state: cfg?.state,
      });
    }
    return out;
  }

  /**
   * `entries` is keyed by the node's stats URL, e.g.
   * ".../mgmt/tm/ltm/node/~Common~10.0.1.10/stats" - the `~`-separated
   * segment is the node's fullPath ("/Common/10.0.1.10"). Each entry's
   * `nestedStats.entries` is a flat map of stat name -> `{value}` (numeric) or
   * `{description}` (string). Merged with the plain `/mgmt/tm/ltm/node` config
   * list, keyed by fullPath, same pattern as `normalizePools`/`normalizeVirtualServers`.
   */
  private normalizeNodes(list: F5NodeListRaw | null, raw: F5StatsEnvelope | null): F5Node[] {
    const config = this.configByFullPath(list?.items);

    const out: F5Node[] = [];
    if (!raw?.entries) return out;

    for (const [url, entry] of Object.entries(raw.entries)) {
      const stats = entry?.nestedStats?.entries;
      if (!stats) continue;

      const fullPath = this.statsFullPath(url, stats);
      if (!fullPath) {
        this.logger.error(`F5 node stats entry with no extractable name: ${url}`);
        continue;
      }

      const name = this.lastPathSegment(fullPath);
      const cfg = config.get(fullPath);
      out.push({
        name,
        fullPath,
        address: this.str(stats.addr?.description) || name,
        monitorStatus: this.str(stats.monitorStatus?.description) || undefined,
        availabilityState: this.str(stats['status.availabilityState']?.description) || undefined,
        enabledState: this.str(stats['status.enabledState']?.description) || undefined,
        statusReason: this.str(stats['status.statusReason']?.description) || undefined,
        curConns: stats['serverside.curConns']?.value,
        maxConns: stats['serverside.maxConns']?.value,
        bitsIn: stats['serverside.bitsIn']?.value,
        bitsOut: stats['serverside.bitsOut']?.value,
        totConns: stats['serverside.totConns']?.value,
        pktsIn: stats['serverside.pktsIn']?.value,
        pktsOut: stats['serverside.pktsOut']?.value,
        connectionLimit: cfg?.connectionLimit,
        dynamicRatio: cfg?.dynamicRatio,
        monitor: cfg?.monitor,
        ratio: cfg?.ratio,
      });
    }
    return out;
  }

  /**
   * Merges pool config (from the plain list endpoint) with pool stats (same
   * `entries`/`nestedStats` envelope as node stats), keyed by pool fullPath.
   */
  private normalizePools(list: F5PoolListRaw | null, statsRaw: F5StatsEnvelope | null): F5Pool[] {
    const config = this.configByFullPath(list?.items);

    const out: F5Pool[] = [];
    if (!statsRaw?.entries) return out;

    for (const [url, entry] of Object.entries(statsRaw.entries)) {
      const stats = entry?.nestedStats?.entries;
      if (!stats) continue;

      const fullPath = this.statsFullPath(url, stats);
      if (!fullPath) {
        this.logger.error(`F5 pool stats entry with no extractable name: ${url}`);
        continue;
      }

      const cfg = config.get(fullPath);
      out.push({
        name: this.lastPathSegment(fullPath),
        fullPath,
        loadBalancingMode: cfg?.loadBalancingMode,
        monitor: cfg?.monitor,
        allowNat: cfg?.allowNat,
        allowSnat: cfg?.allowSnat,
        minActiveMembers: cfg?.minActiveMembers,
        serviceDownAction: cfg?.serviceDownAction,
        slowRampTime: cfg?.slowRampTime,
        availabilityState: this.str(stats['status.availabilityState']?.description) || undefined,
        enabledState: this.str(stats['status.enabledState']?.description) || undefined,
        statusReason: this.str(stats['status.statusReason']?.description) || undefined,
        activeMemberCnt: stats.activeMemberCnt?.value,
        availableMemberCnt: stats.availableMemberCnt?.value,
        memberCnt: stats.memberCnt?.value,
        curConns: stats['serverside.curConns']?.value,
        maxConns: stats['serverside.maxConns']?.value,
        bitsIn: stats['serverside.bitsIn']?.value,
        bitsOut: stats['serverside.bitsOut']?.value,
        totConns: stats['serverside.totConns']?.value,
        pktsIn: stats['serverside.pktsIn']?.value,
        pktsOut: stats['serverside.pktsOut']?.value,
      });
    }
    return out;
  }

  /**
   * Merges virtual server config (from the plain list endpoint) with stats
   * (same `entries`/`nestedStats` envelope as node/pool stats, but
   * `clientside.*` fields since a virtual server's counters describe the
   * client-facing side of the connection), keyed by virtual server fullPath.
   */
  private normalizeVirtualServers(
    list: F5VirtualServerListRaw | null,
    statsRaw: F5StatsEnvelope | null,
  ): F5VirtualServer[] {
    const config = this.configByFullPath(list?.items);

    const out: F5VirtualServer[] = [];
    if (!statsRaw?.entries) return out;

    for (const [url, entry] of Object.entries(statsRaw.entries)) {
      const stats = entry?.nestedStats?.entries;
      if (!stats) continue;

      const fullPath = this.statsFullPath(url, stats);
      if (!fullPath) {
        this.logger.error(`F5 virtual server stats entry with no extractable name: ${url}`);
        continue;
      }

      const cfg = config.get(fullPath);
      out.push({
        name: this.lastPathSegment(fullPath),
        fullPath,
        destination: cfg?.destination || this.str(stats.destination?.description) || undefined,
        pool: cfg?.pool,
        enabled: cfg?.enabled,
        ipProtocol: cfg?.ipProtocol,
        availabilityState: this.str(stats['status.availabilityState']?.description) || undefined,
        enabledState: this.str(stats['status.enabledState']?.description) || undefined,
        statusReason: this.str(stats['status.statusReason']?.description) || undefined,
        curConns: stats['clientside.curConns']?.value,
        maxConns: stats['clientside.maxConns']?.value,
        bitsIn: stats['clientside.bitsIn']?.value,
        bitsOut: stats['clientside.bitsOut']?.value,
        totConns: stats['clientside.totConns']?.value,
        mask: cfg?.mask,
        source: cfg?.source,
        sourceAddressTranslationType: cfg?.sourceAddressTranslation?.type,
        translateAddress: cfg?.translateAddress,
        translatePort: cfg?.translatePort,
        connectionLimit: cfg?.connectionLimit,
        vsIndex: cfg?.vsIndex,
        syncookieStatus: this.str(stats.syncookieStatus?.description) || undefined,
        pktsIn: stats['clientside.pktsIn']?.value,
        pktsOut: stats['clientside.pktsOut']?.value,
        connDurationMin: stats.csMinConnDur?.value,
        connDurationMax: stats.csMaxConnDur?.value,
        connDurationMean: stats.csMeanConnDur?.value,
        vlansEnabled: cfg?.vlansEnabled,
        vlansDisabled: cfg?.vlansDisabled,
        vlans: cfg?.vlans,
      });
    }
    return out;
  }

  /** `/mgmt/tm/ltm/virtual-address` is a plain config list, no stats endpoint. */
  private normalizeVirtualAddresses(list: F5VirtualAddressListRaw | null): F5VirtualAddress[] {
    const out: F5VirtualAddress[] = [];
    for (const item of list?.items ?? []) {
      const fullPath = this.listFullPath(item);
      if (!fullPath) continue;
      out.push({
        name: this.lastPathSegment(fullPath),
        fullPath,
        address: item.address,
        mask: item.mask,
        arp: item.arp,
        icmpEcho: item.icmpEcho,
        routeAdvertisement: item.routeAdvertisement,
        floating: item.floating,
        connectionLimit: item.connectionLimit,
        trafficGroup: item.trafficGroup,
        enabled: item.enabled,
        autoDelete: item.autoDelete,
      });
    }
    return out;
  }

  /**
   * Merges physical interface config (`/mgmt/tm/net/interface`) with stats
   * (same `entries`/`nestedStats` envelope, but flat `counters.*` fields
   * instead of `serverside.*`/`clientside.*` - not direction-split, F5
   * reports one combined errorsAll/dropsAll counter per port) and derives
   * `trunkName` by reverse-indexing `trunkList.items[].interfaces`.
   */
  private normalizeInterfaces(
    list: F5InterfaceListRaw | null,
    statsRaw: F5StatsEnvelope | null,
    trunkList: F5TrunkListRaw | null,
  ): F5Interface[] {
    const config = new Map<string, NonNullable<F5InterfaceListRaw['items']>[number]>();
    for (const item of list?.items ?? []) {
      if (item.name) config.set(item.name, item);
    }

    const trunkByMember = new Map<string, string>();
    for (const trunk of trunkList?.items ?? []) {
      for (const member of trunk.interfaces ?? []) {
        if (trunk.name) trunkByMember.set(member, trunk.name);
      }
    }

    const out: F5Interface[] = [];
    if (!statsRaw?.entries) return out;

    for (const [url, entry] of Object.entries(statsRaw.entries)) {
      const stats = entry?.nestedStats?.entries;
      if (!stats) continue;

      const name = this.nameFromStatsUrl(url) ?? this.str(stats.name?.description);
      if (!name) {
        this.logger.error(`F5 interface stats entry with no extractable name: ${url}`);
        continue;
      }

      const cfg = config.get(name);
      const { speedMbps, duplex } = this.parseMediaActive(cfg?.mediaActive);
      out.push({
        name,
        enabled: cfg?.enabled,
        mtu: cfg?.mtu,
        mediaActive: cfg?.mediaActive,
        speedMbps,
        duplex,
        macAddress: cfg?.macAddress,
        lldpAdmin: cfg?.lldpAdmin,
        stp: cfg?.stp,
        bundle: cfg?.bundle,
        trunkName: trunkByMember.get(name),
        operationalStatus: this.str(stats.status?.description) || undefined,
        bitsIn: stats['counters.bitsIn']?.value,
        bitsOut: stats['counters.bitsOut']?.value,
        pktsIn: stats['counters.pktsIn']?.value,
        pktsOut: stats['counters.pktsOut']?.value,
        errorsAll: stats['counters.errorsAll']?.value,
        dropsAll: stats['counters.dropsAll']?.value,
      });
    }
    return out;
  }

  /** "10000T-FD" -> { speedMbps: 10000, duplex: "Full" }; unparseable/missing input yields both undefined. */
  private parseMediaActive(mediaActive: string | undefined): { speedMbps?: number; duplex?: string } {
    if (!mediaActive) return {};
    const match = mediaActive.match(/^(\d+)\w*-(FD|HD)$/i);
    if (!match) return {};
    return { speedMbps: Number(match[1]), duplex: match[2].toUpperCase() === 'FD' ? 'Full' : 'Half' };
  }

  /**
   * Merges LACP trunk (Port Channel) config (`/mgmt/tm/net/trunk`) with
   * stats (bits/pkts in/out only - no errors/discards at trunk level).
   * `speedMbps` has no source field on this endpoint, so it's derived as
   * the sum of the trunk's member physical interfaces' parsed speeds.
   */
  private normalizeTrunks(
    list: F5TrunkListRaw | null,
    statsRaw: F5StatsEnvelope | null,
    interfaces: F5Interface[],
  ): F5Trunk[] {
    const config = new Map<string, NonNullable<F5TrunkListRaw['items']>[number]>();
    for (const item of list?.items ?? []) {
      if (item.name) config.set(item.name, item);
    }
    const speedByInterface = new Map(interfaces.map(i => [i.name, i.speedMbps]));

    const out: F5Trunk[] = [];
    if (!statsRaw?.entries) return out;

    for (const [url, entry] of Object.entries(statsRaw.entries)) {
      const stats = entry?.nestedStats?.entries;
      if (!stats) continue;

      const name = this.nameFromStatsUrl(url) ?? this.str(stats.name?.description);
      if (!name) {
        this.logger.error(`F5 trunk stats entry with no extractable name: ${url}`);
        continue;
      }

      const cfg = config.get(name);
      const speedMbps = (cfg?.interfaces ?? []).reduce((sum, memberName) => sum + (speedByInterface.get(memberName) ?? 0), 0) || undefined;
      out.push({
        name,
        interfaces: cfg?.interfaces,
        lacp: cfg?.lacp,
        lacpMode: cfg?.lacpMode,
        distributionHash: cfg?.distributionHash,
        workingMbrCount: cfg?.workingMbrCount,
        speedMbps,
        operationalStatus: this.str(stats.status?.description) || undefined,
        bitsIn: stats['counters.bitsIn']?.value,
        bitsOut: stats['counters.bitsOut']?.value,
        pktsIn: stats['counters.pktsIn']?.value,
        pktsOut: stats['counters.pktsOut']?.value,
      });
    }
    return out;
  }

  /**
   * Fetches each VLAN's tagged-interfaces sub-collection (one call per VLAN,
   * same per-item-fetch pattern as `collectPoolMembers`), then merges VLAN
   * config/stats with that + the self-IP list (folded in - see F5Vlan doc).
   */
  private async collectVlans(
    list: F5VlanListRaw | null,
    statsRaw: F5StatsEnvelope | null,
    selfList: F5SelfListRaw | null,
  ): Promise<F5Vlan[]> {
    const vlanPaths = (list?.items ?? []).map(vlan => this.listFullPath(vlan)).filter((p): p is string => !!p);
    const results = await Promise.all(
      vlanPaths.map(path => this.api.fetchPath<F5VlanInterfacesRaw>(`/mgmt/tm/net/vlan/${this.toTildePath(path)}/interfaces`)),
    );
    const vlanInterfacesByPath = new Map<string, string[]>();
    vlanPaths.forEach((path, i) => {
      vlanInterfacesByPath.set(path, (results[i]?.items ?? []).map(m => m.name).filter((n): n is string => !!n));
    });

    return this.normalizeVlans(list, statsRaw, vlanInterfacesByPath, selfList);
  }

  private normalizeVlans(
    list: F5VlanListRaw | null,
    statsRaw: F5StatsEnvelope | null,
    vlanInterfacesByPath: Map<string, string[]>,
    selfList: F5SelfListRaw | null,
  ): F5Vlan[] {
    const config = this.configByFullPath(list?.items);

    // Self IP `vlan` is the owning VLAN's fullPath ("/Common/vlan_external").
    const selfIpsByVlan = new Map<string, string[]>();
    for (const self of selfList?.items ?? []) {
      const vlanPath = this.toFullPath(self.vlan);
      if (!vlanPath || !self.name) continue;
      const entry = `${self.name} (${self.address ?? ''})`;
      if (!selfIpsByVlan.has(vlanPath)) selfIpsByVlan.set(vlanPath, []);
      selfIpsByVlan.get(vlanPath).push(entry);
    }

    const out: F5Vlan[] = [];
    if (!statsRaw?.entries) return out;

    for (const [url, entry] of Object.entries(statsRaw.entries)) {
      const stats = entry?.nestedStats?.entries;
      if (!stats) continue;

      const fullPath = this.statsFullPath(url, stats);
      if (!fullPath) {
        this.logger.error(`F5 vlan stats entry with no extractable name: ${url}`);
        continue;
      }

      const cfg = config.get(fullPath);
      out.push({
        name: this.lastPathSegment(fullPath),
        fullPath,
        tag: cfg?.tag,
        mtu: cfg?.mtu,
        taggedInterfaces: vlanInterfacesByPath.get(fullPath),
        selfIps: selfIpsByVlan.get(fullPath),
        bitsIn: stats['counters.bitsIn']?.value,
        bitsOut: stats['counters.bitsOut']?.value,
      });
    }
    return out;
  }

  /** "/Tenant/App/pool_web" -> "pool_web"; plain names pass through unchanged. */
  private lastPathSegment(value: string): string {
    const parts = value.split('/').filter(Boolean);
    return parts.length ? parts[parts.length - 1] : value;
  }

  /**
   * Partition path (fullPath) of an LTM object or VLAN - its unique key on the
   * BIG-IP (names repeat across partitions, e.g. AS3 tenants). Bare names are
   * in /Common.
   */
  private toFullPath(value: string | undefined): string | undefined {
    if (!value) return undefined;
    return value.startsWith('/') ? value : `/Common/${value}`;
  }

  /**
   * fullPath of a stats entry: from its URL ("…/~Tenant~App~pool_web/stats" ->
   * "/Tenant/App/pool_web", "…/members/~Common~10.0.1.10:80/stats" ->
   * "/Common/10.0.1.10:80"), else the `tmName` / `name` stat.
   */
  private statsFullPath(url: string, stats: NonNullable<NonNullable<F5StatsEnvelope['entries']>[string]['nestedStats']>['entries']): string | undefined {
    const match = url.match(/\/(~[^/]+)\/stats$/);
    if (match) return match[1].replace(/~/g, '/');
    return this.toFullPath(this.str(stats?.tmName?.description) || this.str(stats?.name?.description) || undefined);
  }

  /** fullPath of a config list item: `fullPath`, else partition + name. */
  private listFullPath(item: { name?: string; partition?: string; fullPath?: string }): string | undefined {
    if (item.fullPath) return item.fullPath;
    return item.name ? `/${item.partition || 'Common'}/${item.name}` : undefined;
  }

  /** Config list items indexed by fullPath (the key stats entries are matched by). */
  private configByFullPath<T extends { name?: string; partition?: string; fullPath?: string }>(items: T[] | undefined): Map<string, T> {
    const out = new Map<string, T>();
    for (const item of items ?? []) {
      const fullPath = this.listFullPath(item);
      if (fullPath) out.set(fullPath, item);
    }
    return out;
  }

  /**
   * `/mgmt/tm/sys/cpu` reports Idle/System/User at three rolling windows
   * (fiveSec/oneMin/fiveMin). We use the fiveMin average since it matches
   * this collector's own ~5-minute fetch cadence better than an instant
   * snapshot would.
   */
  private normalizeCpuCores(raw: F5CpuRaw | null): F5CpuCore[] {
    const out: F5CpuCore[] = [];
    if (!raw?.entries) return out;

    for (const entry of Object.values(raw.entries)) {
      const stats = entry?.nestedStats?.entries;
      if (!stats) continue;
      const index = stats.cpuId?.value;
      if (index == null) continue;

      const user = stats.fiveMinAvgUser?.value;
      const system = stats.fiveMinAvgSystem?.value;
      out.push({
        index,
        usage: user != null || system != null ? (user ?? 0) + (system ?? 0) : undefined,
        user,
        system,
        // Derived (100 - user - system) rather than F5's own fiveMinAvgIdle,
        // so Idle/User/System reliably stack to exactly 100 in the UI - the
        // three independently-sampled raw F5 stats don't always sum cleanly.
        idle: user != null || system != null ? 100 - (user ?? 0) - (system ?? 0) : undefined,
      });
    }
    return out.sort((a, b) => a.index - b.index);
  }

  /**
   * `/mgmt/tm/sys/memory` is a single entry, byte counts. Reads
   * `Object.values(raw.entries)[0]` rather than matching the entry key, so
   * it's unaffected by the entry being keyed `.../memory-usage` vs the
   * `.../memory-host` (the key differs between BIG-IP builds).
   */
  private normalizeMemory(raw: F5MemoryRaw | null): F5Memory | null {
    const entry = raw?.entries ? Object.values(raw.entries)[0] : undefined;
    const stats = entry?.nestedStats?.entries;
    const total = stats?.memoryTotal?.value;
    const used = stats?.memoryUsed?.value;
    const free = stats?.memoryFree?.value;
    if (total == null || used == null) return null;
    return {
      totalBytes: total,
      usedBytes: used,
      freeBytes: free ?? total - used,
      usedPercent: total > 0 ? (used / total) * 100 : 0,
      swapUsedBytes: stats?.swapUsed?.value,
      swapFreeBytes: stats?.swapFree?.value,
    };
  }

  /**
   * `/mgmt/tm/sys/version` is a single entry keyed `.../sys/version/0` with
   * all-string stat leaves (Build/Date/Edition/Product/Title/Version).
   */
  private normalizeVersion(raw: F5StatsEnvelope | null): F5Version | null {
    const entry = raw?.entries ? Object.values(raw.entries)[0] : undefined;
    const stats = entry?.nestedStats?.entries;
    if (!stats) return null;
    return {
      product: this.str(stats.Product?.description) || undefined,
      title: this.str(stats.Title?.description) || undefined,
      version: this.str(stats.Version?.description) || undefined,
      build: this.str(stats.Build?.description) || undefined,
      edition: this.str(stats.Edition?.description) || undefined,
      date: this.str(stats.Date?.description) || undefined,
    };
  }

  /**
   * Device-wide performance from `/sys/performance/connections` (active client / server
   * connections, HTTP requests) and `/sys/performance/throughput` (bits In / Out).
   * Real BIG-IP: `Client`/`Server` of the "Active Connections" graph - the entries named
   * `Client Connections`/`Server Connections` there are new connections per second.
   * Simulator fallback (`legacy`): all-stats `Client Connections`/`Server Connections`/`HTTP Requests`
   * are the active connections. Values are stored as received (bits/s) - the simulator's
   * throughput In/Out look like Mbit/s, which is the simulator's bug, not converted here.
   */
  private normalizeDevicePerformance(
    connectionsResult: { payload: F5PerformanceRaw | null; legacy: boolean },
    throughputResult: { payload: F5PerformanceRaw | null; legacy: boolean },
  ): F5DevicePerformance | null {
    const connections = this.parsePerformance(connectionsResult.payload);
    const throughput = this.parsePerformance(throughputResult.payload);
    if (!connections.length && !throughput.length) return null;

    const find = (stats: F5PerformanceStat[], name: string, graph?: string) =>
      stats.find(s => s.name === name && (graph === undefined || s.graph === graph));
    const clientConn = connectionsResult.legacy
      ? find(connections, 'Client Connections')
      : find(connections, 'Client', 'Active Connections');
    const serverConn = connectionsResult.legacy
      ? find(connections, 'Server Connections')
      : find(connections, 'Server', 'Active Connections');
    const httpRequests = find(connections, 'HTTP Requests');
    // Simulator: In/Out exist once, as "Bits In"/"Bits Out".
    const bitsGraph = throughputResult.legacy ? undefined : 'Throughput(bits)';
    const bitsIn = find(throughput, 'In', bitsGraph);
    const bitsOut = find(throughput, 'Out', bitsGraph);

    return {
      clientConnAvg: clientConn?.average,
      clientConnMax: clientConn?.max,
      serverConnAvg: serverConn?.average,
      serverConnMax: serverConn?.max,
      dataInAvg: bitsIn?.average,
      dataInMax: bitsIn?.max,
      dataOutAvg: bitsOut?.average,
      dataOutMax: bitsOut?.max,
      httpRequestsAvg: httpRequests?.average,
      httpRequestsMax: httpRequests?.max,
    };
  }

  /**
   * Flatten a /sys/performance/* response (both shapes, see F5PerformanceRaw) into one row
   * per series: `name` = the URL's series segment (`In`, `Client`, `HTTP Requests`, ...),
   * `graph` = the label entry of the real BIG-IP shape (`Throughput(bits)`, `Active Connections`, ...).
   */
  private parsePerformance(raw: F5PerformanceRaw | null): F5PerformanceStat[] {
    const out: F5PerformanceStat[] = [];
    for (const [url, entry] of Object.entries(raw?.entries ?? {})) {
      const name = this.performanceSeriesName(url);
      let stats = entry?.nestedStats?.entries;
      if (!stats || !name) continue;
      // Simulator throughput: one more level (`In` -> `Bits In` -> values).
      const children = Object.values(stats);
      if (children.length === 1 && children[0]?.nestedStats?.entries) stats = children[0].nestedStats.entries;

      const row: F5PerformanceStat = { name };
      for (const [key, leaf] of Object.entries(stats)) {
        const lower = key.toLowerCase();
        const field = lower === 'average' || lower === 'current' ? lower : lower.startsWith('max') ? 'max' : undefined;
        if (field) {
          row[field] = this.performanceNumber(leaf);
        } else if (typeof leaf?.description === 'string') {
          row.graph = key;
        }
      }
      out.push(row);
    }
    return out;
  }

  /** `https://localhost/mgmt/tm/sys/performance/throughput/Client%20Bits%20In/stats#2` -> `Client Bits In`. */
  private performanceSeriesName(url: string): string | undefined {
    const segment = url.replace(/#\d+$/, '').replace(/\?.*$/, '').replace(/\/stats$/, '').split('/').pop();
    if (!segment) return undefined;
    try {
      return decodeURIComponent(segment);
    } catch {
      return segment;
    }
  }

  /** Real BIG-IP: `{description: "123"}`, simulator: `{value: 123}`. */
  private performanceNumber(leaf: F5PerformanceEntries[string] | undefined): number | undefined {
    const raw = leaf?.value ?? leaf?.description;
    if (raw === undefined || raw === null || raw === '') return undefined;
    const n = typeof raw === 'number' ? raw : parseFloat(raw);
    return Number.isFinite(n) ? n : undefined;
  }

  /**
   * `/mgmt/tm/cm/device` lists every HA peer - pick the entry with
   * `selfDevice: "true"` (falls back to the first item for a standalone box
   * where that flag might be absent).
   */
  private normalizeCmDevice(raw: F5CmDeviceRaw | null): F5CmDevice | null {
    const items = raw?.items ?? [];
    const self = items.find(i => i.selfDevice === 'true') ?? items[0];
    if (!self) return null;
    return {
      hostname: self.hostname,
      serial: self.chassisId,
      managementIp: self.managementIp,
      marketingName: self.marketingName,
      platformId: self.platformId,
      failoverState: self.failoverState,
      location: self.location,
    };
  }

  /**
   * `/mgmt/tm/cm/sync-status` is a single entry with string leaves
   * (color/status/summary/mode), same envelope shape as `/sys/version` -
   * mirrors `normalizeVersion()`. `details` is a nested sub-collection
   * rather than a flat leaf (see F5SyncStatus doc comment) - flattened via
   * `collectDescriptions()` rather than a fixed shape, since that specific
   * nesting has not been verified on a real BIG-IP yet.
   */
  private normalizeSyncStatus(raw: F5StatsEnvelope | null): F5SyncStatus | null {
    const entry = raw?.entries ? Object.values(raw.entries)[0] : undefined;
    const stats = entry?.nestedStats?.entries;
    if (!stats) return null;
    return {
      color: this.str(stats.color?.description) || undefined,
      status: this.str(stats.status?.description) || undefined,
      summary: this.str(stats.summary?.description) || undefined,
      mode: this.str(stats.mode?.description) || undefined,
      details: this.collectDescriptions(stats.details),
    };
  }

  /**
   * Generic best-effort flatten: walks an arbitrarily-nested stats node and
   * collects every string found under a `description` key, so a shape not
   * verified on a real BIG-IP yet (currently just sync-status's `details`)
   * degrades to an empty array instead of throwing.
   */
  private collectDescriptions(node: unknown, out: string[] = []): string[] {
    if (!node || typeof node !== 'object') return out;
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (key === 'description' && typeof value === 'string') {
        out.push(value);
      } else if (value && typeof value === 'object') {
        this.collectDescriptions(value, out);
      }
    }
    return out;
  }

  /** Extract the trailing `~<partition>~<name>/stats` segment's name part. */
  private nameFromStatsUrl(url: string): string | undefined {
    const match = url.match(/~[^~/]+~([^/]+)\/stats$/);
    return match?.[1];
  }

  private str(v: string | undefined): string {
    return v ?? '';
  }
}
