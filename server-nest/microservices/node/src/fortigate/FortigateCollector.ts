import type { ServiceLogger } from '../ts-modules/ServiceLogger';
import { FortigateApiHandler } from './FortigateApiHandler';
import * as FswLog from './helpers/FortigateFswLog';
import type {
  FortigateBgpNeighbor,
  FortigateCapabilities,
  FortigateCentralManagement,
  FortigateCertificate,
  FortigateFetchedData,
  FortigateFortianalyzer,
  FortigateFortimanagerStatus,
  FortigateGlobalConfig,
  FortigateHaChecksum,
  FortigateHaConfig,
  FortigateHaMember,
  FortigateHaPeer,
  FortigateInterface,
  FortigateInterfaceConfig,
  FortigateInterfaceConfigMember,
  FortigateIpsecTunnel,
  FortigateSystemFirmware,
  FortigateLicenseStatus,
  FortigateLinkMonitor,
  FortigateManagedAp,
  FortigateManagedSwitch,
  FortigateManagedSwitchPort,
  FortigateNtpStatus,
  FortigateOspfNeighbor,
  FortigatePerformanceStatus,
  FortigateResourceUsage,
  FortigateSdwanHealthCheck,
  FortigateSensor,
  FortigateSslVpnSession,
  FortigateSslVpnStats,
  FortigateSystemStatus,
  FortigateSystemTime,
  FortigateTransceiver,
  FortigateVdom,
  FortigateVdomResources,
  FortigateVdomResourceObject,
  FortigateWebUiState,
} from './Types';

/**
 * FortigateCollector
 *
 * Fetches all data we need for one fetch cycle and normalizes each endpoint
 * into the verified shape declared in `Types.ts`. Every per-endpoint
 * normalizer carries a JSDoc reference to:
 *   - probe parser     (../forti_gate/fortigate_exporter/pkg/probe/<name>.go)
 *   - probe testdata   (../forti_gate/fortigate_exporter/pkg/probe/testdata/<name>.jsonnet)
 *   - audit reference  (.cursor/projects/fortigate/07-endpoint-reality.md)
 *
 * Phases (gating):
 *   1. architecture + capability detection
 *   2. health-only signals (sensors, ha-peer, ap_status, ...)
 *   3. configuration (license, ntp, certs, central management, ...)
 *   4. performance metrics (resource usage, perf status, vdom resources, ...)
 *
 * Robustness rules:
 *   - per-endpoint try/catch is owned by FortigateApiHandler (returns null on
 *     transport error), this class never throws on a single endpoint failure.
 *   - normalizers tolerate the simulator and the upstream fortigate exporter
 *     samples ("DUAL FORMAT" comments in the docs).
 */
export class FortigateCollector {
  constructor(
    private readonly api: FortigateApiHandler,
    private readonly logger: ServiceLogger,
  ) {}

  /** @param hasCounterBaseline whether a previous counter snapshot exists; used
   *  only to label the FSW debug `outcome` line (first-fetch vs steady state). */
  async collectAll(hasCounterBaseline = false): Promise<FortigateFetchedData> {
    const fetchTimestamp = Math.floor(Date.now() / 1000);

    // --- Phase 0: connection probe (read top-level metadata for ha-peer gate). ---
    const systemStatus = this.normalizeSystemStatus(
      await this.api.fetchEndpoint('systemStatus'),
    );

    // --- Phase 1: architecture + capability detection ---
    const phase1Ids = [
      'cmdbVdom',
      'cmdbHa',
      'cmdbGlobal',
      'cmdbInterface',
      'systemFirmware',
      'interfaceSelect',
      'vpnIpsec',
      'vpnSsl',
      'sdwanHealthCheck',
      'linkMonitor',
      'bgpNeighbors',
      'bgpNeighbors6',
      'ospfNeighbors',
      'haStatistics',
      'managedSwitches',
      'cmdbManagedSwitch',
      'managedAps',
    ];
    const p1 = await this.api.fetchMany(phase1Ids);

    const vdomsRaw = this.normalizeVdoms(p1.cmdbVdom);
    const haConfig = this.normalizeHaConfig(p1.cmdbHa);
    const globalConfig = this.normalizeGlobalConfig(p1.cmdbGlobal);
    const interfaceConfigs = this.normalizeCmdbInterfaces(p1.cmdbInterface);
    const cmdbInterfaceAvailable = interfaceConfigs.size > 0;
    const systemFirmware = this.normalizeSystemFirmware(p1.systemFirmware);
    const interfaces = this.normalizeInterfaces(p1.interfaceSelect);
    const vpnIpsec = this.normalizeIpsecTunnels(p1.vpnIpsec);
    const vpnSsl = this.normalizeSslVpnSessions(p1.vpnSsl);
    const sdwan = this.normalizeHealthCheck(p1.sdwanHealthCheck);
    const linkMonitor = this.normalizeHealthCheck(p1.linkMonitor);
    const bgpV4 = this.normalizeBgpNeighbors(p1.bgpNeighbors, 'ipv4');
    const bgpV6 = this.normalizeBgpNeighbors(p1.bgpNeighbors6, 'ipv6');
    const bgpNeighbors = [...bgpV4, ...bgpV6];
    const ospfNeighbors = this.normalizeOspfNeighbors(p1.ospfNeighbors);
    const ha = this.normalizeHaMembers(p1.haStatistics);
    let managedSwitches = this.normalizeManagedSwitches(p1.managedSwitches);
    // Backfill description/switch-id from CMDB for switches without `name`.
    const cmdbSwitches = this.normalizeCmdbManagedSwitches(p1.cmdbManagedSwitch);
    if (cmdbSwitches.size > 0) {
      managedSwitches = this.mergeManagedSwitchIdentity(managedSwitches, cmdbSwitches);
    }
    // Backfill per-port description (Cisco-style port alias) from the same
    // CMDB payload; /status has no `description` field on any firmware.
    const cmdbPortDescriptions = this.normalizeCmdbManagedSwitchPortDescriptions(p1.cmdbManagedSwitch);
    if (cmdbPortDescriptions.size > 0) {
      managedSwitches = this.mergeManagedSwitchPortDescriptions(managedSwitches, cmdbPortDescriptions);
    }
    const managedAps = this.normalizeManagedAps(p1.managedAps);

    const capabilities: FortigateCapabilities = {
      hasVpn: vpnIpsec.length > 0,
      hasSslVpn: vpnSsl.length > 0,
      hasSdwan: sdwan.length > 0,
      hasLinkMonitor: linkMonitor.length > 0,
      hasBgp: bgpNeighbors.length > 0,
      hasOspf: ospfNeighbors.length > 0,
      hasHA: ha.length > 1,
      hasFortiSwitch: managedSwitches.length > 0,
      hasFortiAP: managedAps.length > 0,
    };
    this.logger.debug(`FortiGate capabilities: ${JSON.stringify(capabilities)}`, 1);

    // --- Phase 2: health ---
    const phase2Ids = [
      'sensorInfo',
      'haChecksums',
      'fortimanagerStatus',
      'fortianalyzer',
      'centralManagement',
      'availableCertificates',
    ];
    if (this.firmwareSupportsHaPeer(systemStatus)) phase2Ids.push('haPeer');
    if (capabilities.hasFortiAP) phase2Ids.push('apStatus');
    if (capabilities.hasFortiSwitch) {
      phase2Ids.push('managedSwitchHealth', 'managedSwitchPortStats');
    }
    const p2 = await this.api.fetchMany(phase2Ids);

    // Enrich switches before processors: port counters, then health.
    if (capabilities.hasFortiSwitch) {
      const portStatsByKey = this.normalizeManagedSwitchPortStats(p2.managedSwitchPortStats);
      if (portStatsByKey.size > 0) {
        managedSwitches = this.mergeManagedSwitchPortStats(managedSwitches, portStatsByKey);
      }

      const healthByKey = this.normalizeManagedSwitchHealth(p2.managedSwitchHealth);
      if (healthByKey.size > 0) {
        managedSwitches = managedSwitches.map(sw => {
          const h = this.lookupSwitchHealth(sw, healthByKey);
          return h ? { ...sw, ...h } : sw;
        });
      }

      this.logFortiswitchDiagnostics(managedSwitches, portStatsByKey, healthByKey, hasCounterBaseline);
    }

    const sensors = this.normalizeSensors(p2.sensorInfo);
    const haChecksums = this.normalizeHaChecksums(p2.haChecksums);
    const haPeer = this.normalizeHaPeer(p2.haPeer);
    const fortimanager = this.normalizeFortimanagerStatus(p2.fortimanagerStatus);
    const fortianalyzer = this.normalizeFortianalyzer(p2.fortianalyzer);
    const centralManagement = this.normalizeCentralManagement(p2.centralManagement);
    const certificates = this.normalizeCertificates(p2.availableCertificates);

    // --- Phase 3: configuration ---
    const phase3Ids = ['systemTime', 'ntpStatus', 'transceivers', 'licenseStatus', 'webUiState'];
    if (capabilities.hasSslVpn) phase3Ids.push('vpnSslStats');
    const p3 = await this.api.fetchMany(phase3Ids);

    const systemTime = this.normalizeSystemTime(p3.systemTime);
    const ntp = this.normalizeNtp(p3.ntpStatus);
    const transceivers = this.normalizeTransceivers(p3.transceivers);
    const licenses = this.normalizeLicense(p3.licenseStatus);
    const webUiState = this.normalizeWebUiState(p3.webUiState);
    const vpnSslStats = capabilities.hasSslVpn
      ? this.normalizeSslVpnStats(p3.vpnSslStats)
      : [];

    // --- Phase 4: performance ---
    const phase4Ids = ['resourceUsageGlobal', 'performanceStatus', 'resourceUsagePerVdom', 'vdomResource'];
    if (capabilities.hasBgp) {
      phase4Ids.push('bgpPaths', 'bgpPaths6');
    }
    const p4 = await this.api.fetchMany(phase4Ids);

    const resourceUsageGlobal = this.normalizeResourceUsageGlobal(p4.resourceUsageGlobal);
    const performanceStatus = this.normalizePerformanceStatus(p4.performanceStatus);
    const resourceUsagePerVdom = this.normalizeResourceUsagePerVdom(p4.resourceUsagePerVdom);
    const vdomResources = this.normalizeVdomResources(p4.vdomResource);

    if (capabilities.hasBgp) {
      this.stitchBgpPaths(bgpNeighbors, p4.bgpPaths, p4.bgpPaths6);
    }

    // Derive VDOM list from cross-vdom endpoints when cmdb/system/vdom is
    // unavailable (token without cmdb scope -> 404). Always include 'root'
    // and any VDOM observed via interfaces, ipsec, ha-stats, vdom-resource.
    const vdoms = this.fillVdomFallback(vdomsRaw, [
      ...interfaces,
      ...vpnIpsec,
      ...vpnSsl,
      ...sdwan,
      ...linkMonitor,
      ...bgpNeighbors,
      ...ospfNeighbors,
      ...vdomResources,
      ...resourceUsagePerVdom.values(),
    ]);

    return {
      systemStatus,
      haConfig,
      globalConfig,
      vdoms,
      capabilities,
      interfaces,
      interfaceConfigs,
      cmdbInterfaceAvailable,
      systemFirmware,
      transceivers,
      vpnIpsec,
      vpnSsl,
      vpnSslStats,
      sdwan,
      linkMonitor,
      bgpNeighbors,
      ospfNeighbors,
      ha,
      haPeer,
      haChecksums,
      managedSwitches,
      managedAps,
      sensors,
      ntp,
      systemTime,
      certificates,
      licenses,
      centralManagement,
      fortimanager,
      fortianalyzer,
      webUiState,
      resourceUsageGlobal,
      performanceStatus,
      resourceUsagePerVdom,
      vdomResources,
      fetchTimestamp,
    };
  }

  // ===========================================================================
  // system/status
  //   probe: system_status.go    sample: status.jsonnet
  // ===========================================================================
  private normalizeSystemStatus(payload: unknown): FortigateSystemStatus | null {
    const obj = this.firstObject<Record<string, unknown>>(payload);
    if (!obj) return null;
    return {
      hostname: this.str(obj.hostname),
      serial: this.str(obj.serial),
      version: this.str(obj.version),
      build: typeof obj.build === 'number' ? obj.build : this.str(obj.build),
      model: this.str(obj.model),
      model_name: this.str(obj.model_name),
      log_disk_status: this.str(obj.log_disk_status),
      current_time: this.str(obj.current_time),
    };
  }

  // ===========================================================================
  // cmdb/system/vdom
  // ===========================================================================
  private normalizeVdoms(payload: unknown): FortigateVdom[] {
    const out: FortigateVdom[] = [];
    const rows = this.toArray<Record<string, unknown>>(payload);
    for (const r of rows) {
      const name = this.str(r.name);
      if (!name) continue;
      out.push({
        name,
        status: this.str(r.status),
        short_name: this.str(r['short-name'] ?? r.short_name),
        vdom_type: this.str(r['vdom-type'] ?? r.vdom_type),
        vcluster_id: this.num(r['vcluster-id'] ?? r.vcluster_id),
      });
    }
    return out;
  }

  // ===========================================================================
  // cmdb/system/ha
  // ===========================================================================
  private normalizeHaConfig(payload: unknown): FortigateHaConfig | null {
    const obj = this.firstObject<Record<string, unknown>>(payload);
    if (!obj) return null;
    return {
      mode: this.str(obj.mode),
      group_name: this.str(obj['group-name'] ?? obj.group_name),
      group_id: this.num(obj['group-id'] ?? obj.group_id),
      priority: this.num(obj.priority),
      hbdev: this.str(obj.hbdev),
      monitor: this.str(obj.monitor),
      override: this.str(obj.override),
      schedule: this.str(obj.schedule),
    };
  }

  // ===========================================================================
  // cmdb/system/global
  // ===========================================================================
  private normalizeGlobalConfig(payload: unknown): FortigateGlobalConfig | null {
    const obj = this.firstObject<Record<string, unknown>>(payload);
    if (!obj) return null;
    return {
      hostname: this.str(obj.hostname),
      alias: this.str(obj.alias),
      admin_port: this.num(obj['admin-port']),
      admin_sport: this.num(obj['admin-sport']),
      admintimeout: this.num(obj.admintimeout),
      language: this.str(obj.language),
      timezone: this.str(obj.timezone),
      vdom_mode: this.str(obj['vdom-mode'] ?? obj.vdom_mode),
    };
  }

  // ===========================================================================
  // cmdb/system/interface -- config metadata (type, role, member, ...)
  // ===========================================================================
  private normalizeCmdbInterfaces(payload: unknown): Map<string, FortigateInterfaceConfig> {
    const out = new Map<string, FortigateInterfaceConfig>();
    if (!payload) return out;

    const buckets = this.toArray<Record<string, unknown>>(payload);
    for (const bucket of buckets) {
      const vdom = this.str(bucket.vdom) || 'root';
      const results = Array.isArray(bucket.results)
        ? bucket.results
        : bucket.name != null || bucket.q_origin_key != null
          ? [bucket]
          : [];
      for (const raw of results) {
        if (!raw || typeof raw !== 'object') continue;
        const row = raw as Record<string, unknown>;
        const name = this.str(row.name) || this.str(row.q_origin_key);
        if (!name) continue;
        const members: FortigateInterfaceConfigMember[] = [];
        if (Array.isArray(row.member)) {
          for (const m of row.member) {
            if (!m || typeof m !== 'object') continue;
            const mr = m as Record<string, unknown>;
            const ifaceName = this.str(mr.interface_name ?? mr['interface-name']);
            if (ifaceName) members.push({ interface_name: ifaceName });
          }
        }
        const key = `${vdom}:${name}`;
        out.set(key, {
          name,
          vdom,
          type: this.str(row.type),
          role: this.str(row.role),
          dedicated_to: this.str(row['dedicated-to'] ?? row.dedicated_to),
          fortilink: this.str(row.fortilink),
          aggregate_type: this.str(row['aggregate-type'] ?? row.aggregate_type),
          member: members,
          description: this.str(row.description),
          alias: this.str(row.alias),
          status: this.str(row.status),
          mode: this.str(row.mode),
        });
      }
    }
    return out;
  }

  // ===========================================================================
  // monitor/system/firmware
  // ===========================================================================
  private normalizeSystemFirmware(payload: unknown): FortigateSystemFirmware | null {
    const obj = this.firstObject<Record<string, unknown>>(payload);
    if (!obj) return null;
    const results = (obj.results && typeof obj.results === 'object'
      ? obj.results
      : obj) as Record<string, unknown>;
    const current = (results.current && typeof results.current === 'object'
      ? results.current
      : {}) as Record<string, unknown>;
    const available = Array.isArray(results.available) ? results.available : [];
    const version = this.str(current.version);
    const build = current.build;
    const product = this.str(current.name);
    if (!version && !product && available.length === 0) return null;
    return {
      product,
      version,
      build: build != null ? (typeof build === 'number' ? build : this.str(build)) : undefined,
      updatesAvailable: available.length,
    };
  }

  // ===========================================================================
  // system/interface/select
  //   probe: system_interface.go   sample: interface.jsonnet
  // ===========================================================================
  //
  // Real shape after unwrap:
  //   array of `{ [ifaceName]: ifaceData, vdom: 'root' }`  (one bucket per VDOM)
  //
  // Inside each bucket, the unwrap merged `vdom` into the map; iface entries
  // are everything else. Each iface row carries: id, name, alias, mac, ip,
  // mask, link (bool), speed (Mbps), duplex (0|1), tx/rx_*, vlanid?, interface?,
  // aggregate?, aggregate_member?.
  //
  private normalizeInterfaces(payload: unknown): FortigateInterface[] {
    const out: FortigateInterface[] = [];
    const buckets = this.toArray<Record<string, unknown>>(payload);
    for (const bucket of buckets) {
      const vdom = this.str(bucket.vdom);
      // If the bucket itself is an iface row (single-bucket simulator case),
      // it has identifying fields like `link`/`mac`/`ip`. Otherwise its keys
      // are iface names mapping to iface objects.
      const looksLikeRow =
        typeof bucket.name === 'string' &&
        (bucket.link !== undefined || bucket.mac !== undefined);
      if (looksLikeRow) {
        out.push(this.coerceInterface(bucket, vdom, this.str(bucket.name) || ''));
        continue;
      }
      for (const [key, val] of Object.entries(bucket)) {
        if (key === 'vdom') continue;
        if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
        out.push(this.coerceInterface(val as Record<string, unknown>, vdom, key));
      }
    }
    return out;
  }

  private coerceInterface(
    raw: Record<string, unknown>,
    vdom: string | undefined,
    fallbackName: string,
  ): FortigateInterface {
    const name = this.str(raw.name) || fallbackName;
    const linkRaw = raw.link;
    const link =
      typeof linkRaw === 'boolean' ? linkRaw
      : linkRaw === 'up' ? true
      : linkRaw === 'down' ? false
      : undefined;
    const duplexRaw = raw.duplex;
    let duplex: FortigateInterface['duplex'];
    if (duplexRaw === 1 || duplexRaw === '1' || duplexRaw === 'full') duplex = 'full';
    else if (duplexRaw === 0 || duplexRaw === '0' || duplexRaw === 'half') duplex = 'half';
    else duplex = undefined;
    const aggregateMember = Array.isArray(raw.aggregate_member)
      ? (raw.aggregate_member as unknown[]).filter((x): x is string => typeof x === 'string')
      : undefined;
    return {
      name,
      vdom: this.str(raw.vdom) || vdom,
      alias: this.str(raw.alias),
      link,
      speed: this.num(raw.speed),
      duplex,
      vlanid: this.num(raw.vlanid),
      parent_interface: this.str(raw.interface),
      aggregate: this.str(raw.aggregate),
      aggregate_member: aggregateMember,
      ip: this.str(raw.ip),
      mask: this.num(raw.mask),
      mac: this.str(raw.mac),
      rx_bytes: this.num(raw.rx_bytes),
      tx_bytes: this.num(raw.tx_bytes),
      rx_packets: this.num(raw.rx_packets),
      tx_packets: this.num(raw.tx_packets),
      rx_errors: this.num(raw.rx_errors),
      tx_errors: this.num(raw.tx_errors),
    };
  }

  // ===========================================================================
  // system/interface/transceivers
  // ===========================================================================
  private normalizeTransceivers(payload: unknown): FortigateTransceiver[] {
    const rows = this.toArray<Record<string, unknown>>(payload);
    return rows.map(r => ({
      interface: this.str(r.interface),
      vendor: this.str(r.vendor),
      vendor_part_number: this.str(r.vendor_part_number),
      vendor_serial_number: this.str(r.vendor_serial_number),
      type: this.str(r.type),
    }));
  }

  // ===========================================================================
  // vpn/ipsec
  //   sample: ipsec.jsonnet
  // ===========================================================================
  private normalizeIpsecTunnels(payload: unknown): FortigateIpsecTunnel[] {
    const rows = this.toArray<Record<string, unknown>>(payload);
    const out: FortigateIpsecTunnel[] = [];
    for (const r of rows) {
      if (this.str(r.type) === 'dialup') continue;
      const proxyidRaw = Array.isArray(r.proxyid) ? (r.proxyid as Record<string, unknown>[]) : [];
      out.push({
        name: this.str(r.name),
        vdom: this.str(r.vdom),
        comments: this.str(r.comments),
        type: this.str(r.type) as FortigateIpsecTunnel['type'],
        rgwy: this.str(r.rgwy),
        tun_id: this.str(r.tun_id),
        creation_time: this.num(r.creation_time),
        incoming_bytes: this.num(r.incoming_bytes),
        outgoing_bytes: this.num(r.outgoing_bytes),
        proxyid: proxyidRaw.map(p => ({
          p2name: this.str(p.p2name),
          p2serial: this.num(p.p2serial),
          status: this.str(p.status) as 'up' | 'down' | string,
          expire: this.num(p.expire),
          incoming_bytes: this.num(p.incoming_bytes),
          outgoing_bytes: this.num(p.outgoing_bytes),
          proxy_src: this.coerceProxySelector(p.proxy_src),
          proxy_dst: this.coerceProxySelector(p.proxy_dst),
        })),
      });
    }
    return out;
  }

  private coerceProxySelector(value: unknown): FortigateIpsecTunnel['proxyid'][number]['proxy_src'] {
    if (value == null) return undefined;
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) {
      return value
        .filter((v): v is Record<string, unknown> => v != null && typeof v === 'object')
        .map(v => ({
          subnet: this.str(v.subnet),
          port: this.num(v.port),
          protocol: this.num(v.protocol),
          protocol_name: this.str(v.protocol_name),
        }));
    }
    if (typeof value === 'object') {
      const v = value as Record<string, unknown>;
      return {
        subnet: this.str(v.subnet),
        port: this.num(v.port),
        protocol: this.num(v.protocol),
        protocol_name: this.str(v.protocol_name),
      };
    }
    return undefined;
  }

  // ===========================================================================
  // vpn/ssl + vpn/ssl/stats
  // ===========================================================================
  private normalizeSslVpnSessions(payload: unknown): FortigateSslVpnSession[] {
    const rows = this.toArray<Record<string, unknown>>(payload);
    return rows.map(r => ({
      index: this.num(r.index),
      vdom: this.str(r.vdom),
      user_name: this.str(r.user_name),
      remote_host: this.str(r.remote_host),
      last_login_time: this.str(r.last_login_time),
      last_login_timestamp: this.num(r.last_login_timestamp),
      subsession_desc: this.str(r.subsession_desc),
      subsession_type: this.str(r.subsession_type),
      subsessions: Array.isArray(r.subsessions)
        ? (r.subsessions as Record<string, unknown>[]).map(s => ({
            index: this.num(s.index),
            parent_index: this.num(s.parent_index),
            aip: this.str(s.aip),
            desthost: this.str(s.desthost),
            in_bytes: this.num(s.in_bytes),
            out_bytes: this.num(s.out_bytes),
            mode: this.str(s.mode),
            type: this.str(s.type),
          }))
        : undefined,
    }));
  }

  private normalizeSslVpnStats(payload: unknown): FortigateSslVpnStats[] {
    const rows = this.toArray<Record<string, unknown>>(payload);
    return rows.map(r => ({
      vdom: this.str(r.vdom),
      conserve_mode: typeof r.conserve_mode === 'boolean' ? (r.conserve_mode as boolean) : undefined,
      current: this.coerceCounters(r.current),
      max: this.coerceCounters(r.max),
    }));
  }

  private coerceCounters(value: unknown): { users?: number; tunnels?: number; connections?: number } | undefined {
    if (!value || typeof value !== 'object') return undefined;
    const v = value as Record<string, unknown>;
    return {
      users: this.num(v.users),
      tunnels: this.num(v.tunnels),
      connections: this.num(v.connections),
    };
  }

  // ===========================================================================
  // virtual-wan/health-check + system/link-monitor (DOUBLE-NESTED MAP)
  //   sample: virtual_wan_health_check.jsonnet, link-monitor.jsonnet
  // ===========================================================================
  //
  // After unwrap each row is `{ [monitorName]: { [memberName]: data }, vdom }`.
  // Flatten into rows tagged with `monitor` + `member`.
  //
  private normalizeHealthCheck(payload: unknown): FortigateLinkMonitor[] {
    const out: FortigateLinkMonitor[] = [];
    const rows = this.toArray<Record<string, unknown>>(payload);
    for (const row of rows) {
      const vdom = this.str(row.vdom);
      for (const [monitorName, monitor] of Object.entries(row)) {
        if (monitorName === 'vdom') continue;
        if (!monitor || typeof monitor !== 'object' || Array.isArray(monitor)) continue;
        for (const [memberName, member] of Object.entries(monitor as Record<string, unknown>)) {
          if (!member || typeof member !== 'object' || Array.isArray(member)) continue;
          const m = member as Record<string, unknown>;
          out.push({
            vdom,
            monitor: monitorName,
            member: memberName,
            status: this.str(m.status),
            latency: this.num(m.latency),
            jitter: this.num(m.jitter),
            packet_loss: this.num(m.packet_loss),
            packet_sent: this.num(m.packet_sent),
            packet_received: this.num(m.packet_received),
            session: this.num(m.session),
            tx_bandwidth: this.num(m.tx_bandwidth),
            rx_bandwidth: this.num(m.rx_bandwidth),
            state_changed: this.num(m.state_changed),
            sla_targets_met: Array.isArray(m.sla_targets_met)
              ? (m.sla_targets_met as unknown[]).filter((x): x is number => typeof x === 'number')
              : undefined,
          });
        }
      }
    }
    return out;
  }

  // ===========================================================================
  // router/bgp/neighbors[6]
  //   probe: bgp_neighbors.go   sample: router-bgp-neighbors-v4{,-7.4}.jsonnet
  // ===========================================================================
  private normalizeBgpNeighbors(payload: unknown, fallbackType: 'ipv4' | 'ipv6'): FortigateBgpNeighbor[] {
    const rows = this.toArray<Record<string, unknown>>(payload);
    return rows.map(r => ({
      vdom: this.str(r.vdom),
      neighbor_ip: this.str(r.neighbor_ip),
      local_ip: this.str(r.local_ip),
      remote_as:
        typeof r.remote_as === 'number' ? r.remote_as
        : typeof r.remote_as === 'string' ? r.remote_as
        : undefined,
      admin_status: typeof r.admin_status === 'boolean' ? r.admin_status : undefined,
      state: this.str(r.state),
      type: (this.str(r.type) as 'ipv4' | 'ipv6') || fallbackType,
    }));
  }

  // ===========================================================================
  // router/bgp/paths[6]
  // ===========================================================================
  private stitchBgpPaths(
    neighbors: FortigateBgpNeighbor[],
    pathsV4: unknown,
    pathsV6: unknown,
  ): void {
    // FortiOS bgp/paths rows use `learned_from` (origin neighbor) and
    // `next_hop`; there is no `neighbor_ip` field. Match neighbor_ip of the
    // configured peer against either of these to count routes per peer.
    const counts = new Map<string, number>();
    const tally = (rows: Record<string, unknown>[]) => {
      for (const p of rows) {
        const learnedFrom = this.str(p.learned_from);
        const nextHop = this.str(p.next_hop);
        const ip = learnedFrom || nextHop;
        if (!ip) continue;
        const key = `${this.str(p.vdom) || 'root'}|${ip}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    };
    tally(this.toArray(pathsV4));
    tally(this.toArray(pathsV6));
    for (const n of neighbors) {
      const key = `${n.vdom || 'root'}|${n.neighbor_ip || ''}`;
      if (counts.has(key)) n.paths = counts.get(key);
    }
  }

  // ===========================================================================
  // router/ospf/neighbors
  //   probe: ospf_neighbors.go   sample: router-ospf-neighbors.jsonnet
  // ===========================================================================
  private normalizeOspfNeighbors(payload: unknown): FortigateOspfNeighbor[] {
    const rows = this.toArray<Record<string, unknown>>(payload);
    return rows.map(r => ({
      vdom: this.str(r.vdom),
      neighbor_ip: this.str(r.neighbor_ip),
      router_id: this.str(r.router_id),
      state: this.str(r.state),
      priority: this.num(r.priority),
    }));
  }

  // ===========================================================================
  // system/ha-statistics
  //   probe: system_ha_statistics.go   sample: ha-statistics.jsonnet
  // ===========================================================================
  private normalizeHaMembers(payload: unknown): FortigateHaMember[] {
    const rows = this.toArray<Record<string, unknown>>(payload);
    return rows.map(r => ({
      vdom: this.str(r.vdom),
      hostname: this.str(r.hostname),
      serial_no: this.str(r.serial_no),
      sessions: this.num(r.sessions),
      tnow: this.num(r.tnow),
      tpacket: this.num(r.tpacket),
      tbyte: this.num(r.tbyte),
      vir_usage: this.num(r.vir_usage),
      intr_usage: this.num(r.intr_usage),
      net_usage: this.num(r.net_usage),
      cpu_usage: this.num(r.cpu_usage),
      mem_usage: this.num(r.mem_usage),
    }));
  }

  // ===========================================================================
  // system/ha-peer
  //   probe: system_ha_peer.go   sample: system-ha-peer.jsonnet
  // ===========================================================================
  private normalizeHaPeer(payload: unknown): FortigateHaPeer[] {
    const rows = this.toArray<Record<string, unknown>>(payload);
    return rows.map(r => ({
      hostname: this.str(r.hostname),
      serial_no: this.str(r.serial_no),
      master: typeof r.master === 'boolean' ? r.master : undefined,
      primary: typeof r.primary === 'boolean' ? r.primary : undefined,
      priority: this.num(r.priority),
      vcluster_id: this.num(r.vcluster_id),
    }));
  }

  // ===========================================================================
  // system/ha-checksums
  //   probe: system_ha_checksum.go   sample: ha-checksum.jsonnet
  // ===========================================================================
  private normalizeHaChecksums(payload: unknown): FortigateHaChecksum[] {
    const rows = this.toArray<Record<string, unknown>>(payload);
    return rows.map(r => {
      const checksum = r.checksum && typeof r.checksum === 'object' && !Array.isArray(r.checksum)
        ? Object.fromEntries(
            Object.entries(r.checksum as Record<string, unknown>).filter(
              ([, v]) => typeof v === 'string',
            ) as [string, string][],
          )
        : undefined;
      return {
        serial_no: this.str(r.serial_no),
        is_root_master:
          typeof r.is_root_master === 'number' ? r.is_root_master
          : typeof r.is_root_master === 'boolean' ? r.is_root_master
          : undefined,
        is_manage_master:
          typeof r.is_manage_master === 'number' ? r.is_manage_master
          : typeof r.is_manage_master === 'boolean' ? r.is_manage_master
          : undefined,
        checksum,
      };
    });
  }

  // ===========================================================================
  // switch-controller/managed-switch/status
  //   probe: fortigate_exporter/pkg/probe/managed_switch.go
  //   sample: fortigate_exporter/pkg/probe/testdata/managed-switch.jsonnet
  // ===========================================================================
  //
  // Switch row has TWO parallel sub-structures keyed by interface name:
  //   ports:      [{ interface, status, duplex, speed, port_power, ... }]
  //   port_stats: { [portName]: { rx-bytes, tx-bytes, rx-packets, ... } }
  //
  // The probe URL includes transceiver=true but Port/PortStat structs do not
  // expose optical power (dBm). PoE is port_power [W] only.
  //
  // We MERGE both into a single `ports` array indexed by interface name.
  // Dashed JSON keys in port_stats are translated to underscores so TS reads
  // them via `FortigateManagedSwitchPort`.
  //
  private normalizeManagedSwitches(payload: unknown): FortigateManagedSwitch[] {
    const out: FortigateManagedSwitch[] = [];
    const rows = this.toArray<Record<string, unknown>>(payload);
    for (const sw of rows) {
      const portMap = new Map<string, Record<string, unknown>>();
      // 1. seed from `ports` (info side).
      if (Array.isArray(sw.ports)) {
        for (const p of sw.ports as unknown[]) {
          if (!p || typeof p !== 'object') continue;
          const pr = p as Record<string, unknown>;
          const name = this.str(pr.interface) || this.str(pr.port_name) || '';
          if (!name) continue;
          portMap.set(name, { ...pr, interface_name: name });
        }
      }
      // 2. merge inline `port_stats` (empty on 7.4+; see /port-stats endpoint).
      this.mergePortStatsIntoMap(portMap, sw.port_stats);
      const ports: FortigateManagedSwitchPort[] = [];
      for (const raw of portMap.values()) {
        const port: FortigateManagedSwitchPort = {
          interface_name: this.str(raw.interface_name),
          status: this.str(raw.status),
          duplex: this.str(raw.duplex) as FortigateManagedSwitchPort['duplex'],
          speed: this.num(raw.speed),
          port_power: this.num(raw.port_power),
          power_status: this.num(raw.power_status),
          vlan: this.str(raw.vlan),
          fortilink_port: this.pickBool(raw, 'fortilink_port', 'fortilink-port'),
          fgt_peer_port_name: this.pickStr(raw, 'fgt_peer_port_name', 'fgt-peer-port-name'),
          fgt_peer_device_name: this.pickStr(raw, 'fgt_peer_device_name', 'fgt-peer-device-name'),
          isl_peer_device_name: this.pickStr(raw, 'isl_peer_device_name', 'isl-peer-device-name'),
          isl_peer_port_name: this.pickStr(raw, 'isl_peer_port_name', 'isl-peer-port-name'),
          isl_peer_trunk_name: this.pickStr(raw, 'isl_peer_trunk_name', 'isl-peer-trunk-name'),
          mclag: this.pickBool(raw, 'mclag'),
          mclag_icl: this.pickBool(raw, 'mclag_icl', 'mclag-icl'),
          poe_capable: typeof raw.poe_capable === 'boolean' ? raw.poe_capable : undefined,
          poe_status: this.str(raw.poe_status),
        };
        this.assignPortCounters(port, raw);
        ports.push(port);
      }
      out.push({
        name: this.str(sw.name),
        vdom: this.str(sw.vdom),
        serial: this.str(sw.serial),
        switch_id: this.pickStr(sw, 'switch_id', 'switch-id'),
        os_version: this.str(sw.os_version),
        status: this.str(sw.status) as FortigateManagedSwitch['status'],
        state: this.str(sw.state),
        max_poe_budget: this.num(sw.max_poe_budget),
        connecting_from: this.str(sw.connecting_from),
        join_time: this.str(sw.join_time),
        join_time_raw: this.num(sw.join_time_raw),
        // Topology: name of the FortiGate-side interface that holds the
        // FortiLink uplink for this switch (e.g. "fortilink"). Required by
        // FortigateTopologyBuilder to pin the edge to a real FG iface.
        fgt_peer_intf_name: this.str(sw.fgt_peer_intf_name),
        ports,
      });
    }
    return out;
  }

  // ===========================================================================
  // switch-controller/managed-switch/port-stats (7.4+ counter source)
  // ===========================================================================
  // Payload shapes (post-unwrap), all handled:
  //   - array:        [{ serial|switch-id|name, ports: { portName: {...} } }]  (7.4)
  //   - map:          { "<serial|switch-id>": { ports: {...} }, ... }          (7.6)
  //   - single row:   { serial, ports: {...} }
  //   - vdom=* array: [{ "<serial>": { ports }, vdom }, ...] (per-VDOM maps)
  // Returns an alias index (serial / switch_id / switch-id / name / map-key)
  // -> ports block so the merge can match a /status switch by whichever
  // identifier the firmware exposes.
  private normalizeManagedSwitchPortStats(
    payload: unknown,
  ): Map<string, Record<string, unknown>> {
    const out = new Map<string, Record<string, unknown>>();
    for (const row of this.toPortStatsRows(payload)) {
      const ports = this.objectBlock(row.ports);
      if (!ports) continue;
      for (const alias of this.switchAliasKeys(row)) {
        if (!out.has(alias)) out.set(alias, ports);
      }
    }
    return out;
  }

  /** Normalize a /port-stats payload into rows. Each container is either a switch
   *  row (carries a `ports` block directly) or a serial/switch-id keyed map whose
   *  object-valued entries become rows with the map key injected as `__key`
   *  (string meta keys merged by `unwrapEnvelope`, e.g. `vdom`, are skipped). A
   *  `vdom=*` response is a top-level array of such maps, so we expand every
   *  container the same way regardless of array vs single object. */
  private toPortStatsRows(payload: unknown): Array<Record<string, unknown>> {
    const containers = Array.isArray(payload) ? payload : [payload];
    const rows: Array<Record<string, unknown>> = [];
    for (const container of containers) {
      const obj = this.objectBlock(container);
      if (!obj) continue;
      if (this.objectBlock(obj.ports)) {
        rows.push(obj);
        continue;
      }
      for (const [key, value] of Object.entries(obj)) {
        const inner = this.objectBlock(value);
        if (!inner) continue;
        rows.push(inner.__key === undefined ? { ...inner, __key: key } : inner);
      }
    }
    return rows;
  }

  /** Identity aliases for matching a port-stats row to a /status switch. */
  private switchAliasKeys(row: Record<string, unknown>): string[] {
    const keys: string[] = [];
    for (const v of [row.serial, row.sn, row.switch_id, row['switch-id'], row.name, row.__key]) {
      const s = this.str(v);
      if (s && !keys.includes(s)) keys.push(s);
    }
    return keys;
  }

  /** A plain (non-array) object, or undefined. */
  private objectBlock(v: unknown): Record<string, unknown> | undefined {
    return v && typeof v === 'object' && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : undefined;
  }

  /** Resolve a switch's port-stats block by serial -> switch_id -> name.
   *  Serial-first keeps 7.4 (array+serial) behavior identical; the switch-id /
   *  name fallbacks only fire when serial does not match (7.6 map/switch-id). */
  private resolveSwitchPortStats(
    sw: FortigateManagedSwitch,
    portStatsByKey: Map<string, Record<string, unknown>>,
  ): Record<string, unknown> | undefined {
    for (const k of [sw.serial, sw.switch_id, sw.name]) {
      if (k) {
        const stats = portStatsByKey.get(k);
        if (stats) return stats;
      }
    }
    return undefined;
  }

  /** Merge /port-stats counters into switches lacking inline counters. Ports
   *  not already in /status (internal/CPU) are skipped. */
  private mergeManagedSwitchPortStats(
    switches: FortigateManagedSwitch[],
    portStatsByKey: Map<string, Record<string, unknown>>,
  ): FortigateManagedSwitch[] {
    return switches.map(sw => {
      const hasInlineCounters = (sw.ports ?? []).some(
        p => p.rx_bytes != null || p.tx_bytes != null,
      );
      const stats = this.resolveSwitchPortStats(sw, portStatsByKey);
      if (hasInlineCounters || !stats) return sw;

      const byName = new Map<string, FortigateManagedSwitchPort>(
        (sw.ports ?? []).map(p => [p.interface_name ?? '', p]),
      );
      for (const [portName, raw] of Object.entries(stats)) {
        const port = byName.get(portName);
        if (!port || !raw || typeof raw !== 'object') continue;
        const underscore: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
          underscore[k.replace(/-/g, '_')] = v;
        }
        this.assignPortCounters(port, underscore);
      }
      return { ...sw, ports: [...byName.values()] };
    });
  }

  /** Merge a port_stats block (dashed keys) into a portMap. */
  private mergePortStatsIntoMap(
    portMap: Map<string, Record<string, unknown>>,
    portStats: unknown,
  ): void {
    if (!portStats || typeof portStats !== 'object' || Array.isArray(portStats)) return;
    for (const [portName, raw] of Object.entries(portStats as Record<string, unknown>)) {
      if (!raw || typeof raw !== 'object') continue;
      const existing = portMap.get(portName) ?? { interface_name: portName };
      for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
        existing[k.replace(/-/g, '_')] = v;
      }
      portMap.set(portName, existing);
    }
  }

  private static readonly PORT_COUNTER_KEYS = [
    'rx_bytes', 'tx_bytes', 'rx_packets', 'tx_packets', 'rx_ucast', 'tx_ucast',
    'rx_mcast', 'tx_mcast', 'rx_bcast', 'tx_bcast', 'rx_errors', 'tx_errors',
    'rx_drops', 'tx_drops', 'rx_oversize', 'tx_oversize', 'undersize',
    'fragments', 'jabbers', 'collisions', 'crc_alignments', 'l3packets',
  ] as const;

  private assignPortCounters(
    port: FortigateManagedSwitchPort,
    raw: Record<string, unknown>,
  ): void {
    for (const key of FortigateCollector.PORT_COUNTER_KEYS) {
      const v = this.num(raw[key]);
      if (v != null) (port as Record<string, number>)[key] = v;
    }
  }

  // cmdb/switch-controller/managed-switch — identity (description / switch-id)
  private normalizeCmdbManagedSwitches(
    payload: unknown,
  ): Map<string, { description?: string; switch_id?: string; name?: string }> {
    const out = new Map<string, { description?: string; switch_id?: string; name?: string }>();
    for (const row of this.toArray<Record<string, unknown>>(payload)) {
      const serial = this.pickStr(row, 'sn', 'serial');
      if (!serial) continue;
      out.set(serial, {
        description: this.pickStr(row, 'description', 'comments'),
        switch_id: this.pickStr(row, 'switch_id', 'switch-id'),
        name: this.pickStr(row, 'name'),
      });
    }
    return out;
  }

  /** Backfill CMDB identity without overwriting /status values. */
  private mergeManagedSwitchIdentity(
    switches: FortigateManagedSwitch[],
    cmdbBySerial: Map<string, { description?: string; switch_id?: string; name?: string }>,
  ): FortigateManagedSwitch[] {
    return switches.map(sw => {
      const cmdb = sw.serial ? cmdbBySerial.get(sw.serial) : undefined;
      if (!cmdb) return sw;
      return {
        ...sw,
        name: sw.name ?? cmdb.name,
        switch_id: sw.switch_id ?? cmdb.switch_id,
        description: sw.description ?? cmdb.description,
      };
    });
  }

  // cmdb/switch-controller/managed-switch — per-port description (CMDB
  // `ports[].description`, e.g. Cisco-style port alias). The /status monitor
  // endpoint used by normalizeManagedSwitches() does not carry this field.
  // Keyed by serial -> port name -> description (name matched the same way
  // as the monitor-side `interface_name`: FortiOS CMDB field is `port-name`,
  // with `q_origin_key` as a fallback on some builds).
  private normalizeCmdbManagedSwitchPortDescriptions(
    payload: unknown,
  ): Map<string, Map<string, string>> {
    const out = new Map<string, Map<string, string>>();
    for (const row of this.toArray<Record<string, unknown>>(payload)) {
      const serial = this.pickStr(row, 'sn', 'serial');
      if (!serial || !Array.isArray(row.ports)) continue;
      const portMap = new Map<string, string>();
      for (const p of row.ports as unknown[]) {
        if (!p || typeof p !== 'object') continue;
        const pr = p as Record<string, unknown>;
        const name = this.pickStr(pr, 'port-name', 'port_name', 'q_origin_key');
        const description = this.pickStr(pr, 'description');
        if (!name || !description) continue;
        portMap.set(name, description);
      }
      if (portMap.size > 0) out.set(serial, portMap);
    }
    return out;
  }

  /** Backfill CMDB port descriptions without overwriting existing values. */
  private mergeManagedSwitchPortDescriptions(
    switches: FortigateManagedSwitch[],
    descByPortBySerial: Map<string, Map<string, string>>,
  ): FortigateManagedSwitch[] {
    return switches.map(sw => {
      const descByPort = sw.serial ? descByPortBySerial.get(sw.serial) : undefined;
      if (!descByPort || !sw.ports?.length) return sw;
      return {
        ...sw,
        ports: sw.ports.map(port => {
          const description = port.interface_name ? descByPort.get(port.interface_name) : undefined;
          return description ? { ...port, description: port.description ?? description } : port;
        }),
      };
    });
  }

  // ===========================================================================
  // switch-controller/managed-switch/health
  // ===========================================================================
  // Map keyed by serial (older FW) or switch-id (7.4+); value has `summary`.
  // Matched back via lookupSwitchHealth(); key kept as health_alias. Meta keys
  // injected by unwrapEnvelope (serial/version/...) lack `summary` -> skipped.
  //
  // Payload shapes handled (all post-unwrap):
  //   - single map:      { "<serial>": { summary: {...} }, ... }        (bare call)
  //   - array of maps:   [ { "<serial>": { summary }, vdom }, ... ]     (vdom=*)
  //
  // The health entry value carries NO serial, so the map key (serial on old FW,
  // switch-id/alias on 7.4+) is the only join handle. Across VDOMs that alias is
  // NOT guaranteed unique (two VDOMs may each label a switch "Switch01"), so a
  // vdom=* fetch would collide alias keys and mis-assign CPU/mem. We therefore
  // index each entry under a VDOM-scoped key (`<vdom>\0<alias>`) in addition to
  // the plain alias (first-wins) so lookupSwitchHealth can disambiguate by VDOM.
  private normalizeManagedSwitchHealth(
    payload: unknown,
  ): Map<string, Partial<FortigateManagedSwitch>> {
    const out = new Map<string, Partial<FortigateManagedSwitch>>();
    const blocks = Array.isArray(payload) ? payload : [payload];
    for (const block of blocks) {
      if (!block || typeof block !== 'object' || Array.isArray(block)) continue;
      const b = block as Record<string, unknown>;
      const vdom = this.str(b.vdom);
      for (const [key, entry] of Object.entries(b)) {
        if (!key || !entry || typeof entry !== 'object') continue;
        const summary = (entry as Record<string, unknown>).summary;
        if (!summary || typeof summary !== 'object') continue;
        const s = summary as Record<string, unknown>;
        const parsed: Partial<FortigateManagedSwitch> = {
          health_alias: key,
          cpu_usage: this.num((s.cpu as Record<string, unknown>)?.value),
          mem_usage: this.num((s.memory as Record<string, unknown>)?.value),
          temperature: this.num((s.temperature as Record<string, unknown>)?.value),
          uptime: this.num((s.uptime as Record<string, unknown>)?.value),
          fan_status: this.parseFanStatus(s.fan),
          overall_health: this.str(s.overall),
        };
        if (vdom) out.set(this.switchHealthKey(vdom, key), parsed);
        if (!out.has(key)) out.set(key, parsed);
      }
    }
    return out;
  }

  /** VDOM-scoped health map key. NUL separator can never occur in a VDOM name or
   *  switch alias, so it cannot clash with a plain alias key. */
  private switchHealthKey(vdom: string, alias: string): string {
    return `${vdom}\u0000${alias}`;
  }

  /** Fan: legacy `fan.value`, 7.4+ `fan1`/`fan2`/... — worst-of (first non-OK). */
  private parseFanStatus(fan: unknown): string | undefined {
    if (!fan || typeof fan !== 'object') return undefined;
    const f = fan as Record<string, unknown>;
    const single = this.str((f.fan as Record<string, unknown>)?.value);
    if (single) return single;
    let sawFan = false;
    for (const [k, v] of Object.entries(f)) {
      if (!/^fan\d+$/.test(k) || !v || typeof v !== 'object') continue;
      sawFan = true;
      const val = this.str((v as Record<string, unknown>).value);
      if (val && val.toUpperCase() !== 'OK') return val;
    }
    return sawFan ? 'OK' : undefined;
  }

  /** Match a switch to its health entry by serial, switch-id, then name.
   *  VDOM-scoped keys are tried first so that two VDOMs sharing an alias (e.g.
   *  both labelling a switch "Switch01") never cross-assign under vdom=*; the
   *  plain-alias keys remain as a fallback for bare / single-VDOM responses. */
  private lookupSwitchHealth(
    sw: FortigateManagedSwitch,
    healthByKey: Map<string, Partial<FortigateManagedSwitch>>,
  ): Partial<FortigateManagedSwitch> | undefined {
    const ids = [sw.serial, sw.switch_id, sw.name].filter((k): k is string => !!k);
    if (sw.vdom) {
      for (const k of ids) {
        const h = healthByKey.get(this.switchHealthKey(sw.vdom, k));
        if (h) return h;
      }
    }
    for (const k of ids) {
      const h = healthByKey.get(k);
      if (h) return h;
    }
    return undefined;
  }

  /** Emit `[FGT:FSW]` debug lines (counts only, no identifiers). debug=1 is
   *  self-sufficient to tell apart API failure, merge mismatch, missing health
   *  and first-fetch baseline; debug=2 adds the alias-index size. No-op unless
   *  the host runs with a `debug` level set. */
  private logFortiswitchDiagnostics(
    switches: FortigateManagedSwitch[],
    portStatsByKey: Map<string, Record<string, unknown>>,
    healthByKey: Map<string, Partial<FortigateManagedSwitch>>,
    hasCounterBaseline: boolean,
  ): void {
    const variants = this.api.getEndpointVariants();
    const totalPorts = switches.reduce((n, sw) => n + (sw.ports?.length ?? 0), 0);

    this.logger.debug(
      FswLog.formatFetchLine('managedSwitches', this.api.getLastResult('managedSwitches'), {
        variant: FswLog.variantLabel(variants.managedSwitches),
        switches: switches.length,
        ports: totalPorts,
      }),
      1,
    );
    this.logger.debug(
      FswLog.formatFetchLine('cmdbManagedSwitch', this.api.getLastResult('cmdbManagedSwitch')),
      1,
    );
    const psResult = this.api.getLastResult('managedSwitchPortStats');
    this.logger.debug(
      FswLog.formatFetchLine('managedSwitchPortStats', psResult, {
        variant: FswLog.variantLabel(variants.managedSwitchPortStats),
      }),
      1,
    );
    const hResult = this.api.getLastResult('managedSwitchHealth');
    this.logger.debug(FswLog.formatFetchLine('managedSwitchHealth', hResult), 1);

    const portStats = FswLog.summarizePortStatsMerge(switches);
    const health = FswLog.summarizeHealthMerge(switches, healthByKey);
    this.logger.debug(FswLog.formatPortStatsMerge(portStats), 1);
    this.logger.debug(FswLog.formatHealthMerge(health), 1);
    this.logger.debug(
      FswLog.formatOutcome({
        portStats,
        health,
        portStatsHttp: psResult?.httpCode,
        healthHttp: hResult?.httpCode,
        hasCounterBaseline,
      }),
      1,
    );

    this.logger.debug(
      `[FGT:FSW] index port_stats_keys=${portStatsByKey.size} health_keys=${healthByKey.size} (alias: serial/switch-id/name)`,
      2,
    );
  }

  // ===========================================================================
  // wifi/managed_ap (capability gate; full payload mapped on real APs)
  // ===========================================================================
  private normalizeManagedAps(payload: unknown): FortigateManagedAp[] {
    const rows = this.toArray<Record<string, unknown>>(payload);
    return rows.map(r => ({
      vdom: this.str(r.vdom),
      wtp_id: this.str(r.wtp_id),
      name: this.str(r.name),
      serial: this.str(r.serial),
      model: this.str(r.model),
      os_version: this.str(r.os_version),
      status: this.str(r.status) as FortigateManagedAp['status'],
      cpu_usage: this.num(r.cpu_usage),
      mem_free: this.num(r.mem_free),
      mem_used: this.num(r.mem_used ?? r.memory_used),
      mem_total: this.num(r.mem_total ?? r.memory_total),
      radio_count: this.num(r.radio_count),
      connecting_intf: this.str(r.connecting_interface ?? r.connecting_intf),
      connecting_from: this.str(r.connecting_from),
      radios: this.normalizeManagedApRadios(r),
    }));
  }

  /** FortiOS uses `radio[]` with bandwidth_rx/tx, not `radios` + bw_rx. */
  private normalizeManagedApRadios(ap: Record<string, unknown>): FortigateManagedAp['radios'] {
    const raw = ap.radio ?? ap.radios;
    if (!Array.isArray(raw)) return undefined;
    return raw
      .filter((v): v is Record<string, unknown> => v != null && typeof v === 'object')
      .map(rr => ({
        radio_id: this.num(rr.radio_id),
        bw_rx: this.pickNum(rr, 'bandwidth_rx', 'bw_rx'),
        bw_tx: this.pickNum(rr, 'bandwidth_tx', 'bw_tx'),
        tx_retries: this.pickNum(rr, 'tx_retries_percent', 'tx_retries'),
        tx_discards: this.pickNum(rr, 'tx_discard_percentage', 'tx_discards'),
      }));
  }

  // ===========================================================================
  // system/sensor-info
  //   probe: system_sensor_info.go   sample: system-sensor-info.jsonnet
  // ===========================================================================
  private normalizeSensors(payload: unknown): FortigateSensor[] {
    const rows = this.toArray<Record<string, unknown>>(payload);
    return rows.map(r => {
      const t = r.thresholds && typeof r.thresholds === 'object' ? (r.thresholds as Record<string, unknown>) : {};
      return {
        id: this.str(r.id),
        name: this.str(r.name),
        type: this.str(r.type),
        value: this.num(r.value),
        alarm: typeof r.alarm === 'boolean' ? r.alarm : undefined,
        thresholds: {
          lower_non_recoverable: this.num(t.lower_non_recoverable),
          lower_critical: this.num(t.lower_critical),
          lower_non_critical: this.num(t.lower_non_critical),
          upper_non_critical: this.num(t.upper_non_critical),
          upper_critical: this.num(t.upper_critical),
          upper_non_recoverable: this.num(t.upper_non_recoverable),
        },
      };
    });
  }

  // ===========================================================================
  // system/time + system/ntp/status
  // ===========================================================================
  private normalizeSystemTime(payload: unknown): FortigateSystemTime | null {
    const obj = this.firstObject<Record<string, unknown>>(payload);
    if (!obj) return null;
    const timeRaw = obj.time;
    const time =
      typeof timeRaw === 'number' ? timeRaw
      : typeof timeRaw === 'string' ? (this.num(timeRaw) ?? timeRaw)
      : undefined;
    return {
      iso: this.str(obj.iso),
      time,
      ntpserver: this.str(obj.ntpserver),
      ntpsync: typeof obj.ntpsync === 'boolean' ? obj.ntpsync : undefined,
    };
  }

  private normalizeNtp(payload: unknown): FortigateNtpStatus[] {
    const rows = this.toArray<Record<string, unknown>>(payload);
    return rows.map(r => {
      const list = Array.isArray(r.ntp_server)
        ? (r.ntp_server as Record<string, unknown>[]).map(s => ({
            addr_type: this.num(s.addr_type),
            ip: this.str(s.ip),
            ntp_server: this.str(s.ntp_server),
            reachable: typeof s.reachable === 'boolean' ? s.reachable : undefined,
            selected: typeof s.selected === 'number' ? s.selected
                    : typeof s.selected === 'boolean' ? s.selected
                    : undefined,
            status: this.str(s.status),
            stratum: this.num(s.stratum),
            vrf: this.num(s.vrf),
          }))
        : undefined;
      return {
        vdom: this.str(r.vdom),
        ntpsync: typeof r.ntpsync === 'boolean' ? r.ntpsync : undefined,
        synchronized: typeof r.synchronized === 'boolean' ? r.synchronized : undefined,
        server: this.str(r.server),
        ntp_server: list,
      };
    });
  }

  // ===========================================================================
  // system/available-certificates
  // ===========================================================================
  private normalizeCertificates(payload: unknown): FortigateCertificate[] {
    const rows = this.toArray<Record<string, unknown>>(payload);
    return rows.map(r => ({
      vdom: this.str(r.vdom),
      name: this.str(r.name),
      source: this.str(r.source) as FortigateCertificate['source'],
      type: this.str(r.type) as FortigateCertificate['type'],
      status: this.str(r.status) as FortigateCertificate['status'],
      subject: this.str(r.subject),
      issuer: this.str(r.issuer),
      is_default: typeof r.is_default === 'boolean' ? r.is_default : undefined,
      is_ssl_inspection: typeof r.is_ssl_inspection === 'boolean' ? r.is_ssl_inspection : undefined,
      valid_from: this.num(r.valid_from),
      valid_to: this.num(r.valid_to),
    }));
  }

  // ===========================================================================
  // license/status/select
  // ===========================================================================
  private normalizeLicense(payload: unknown): FortigateLicenseStatus | null {
    const obj = this.firstObject<Record<string, unknown>>(payload);
    if (!obj) return null;
    // Pass-through: keys are license types (antispam, ips, vdom, ...). Caller
    // reads typed entries via FortigateLicenseStatus indexer.
    return obj as FortigateLicenseStatus;
  }

  // ===========================================================================
  // system/central-management/status
  // ===========================================================================
  private normalizeCentralManagement(payload: unknown): FortigateCentralManagement | null {
    const obj = this.firstObject<Record<string, unknown>>(payload);
    if (!obj) return null;
    // Some builds nest fields under `status` object; live API (and exporter
    // probe) uses flat results: mode, server, status, registration_status, ...
    const nested = obj.status && typeof obj.status === 'object' && !Array.isArray(obj.status)
      ? obj.status as Record<string, unknown>
      : null;
    const connectionStatus =
      typeof obj.status === 'string' ? this.str(obj.status)
      : this.str(nested?.connection_status) ?? this.str(obj.connection_status);
    return {
      mode: this.str(obj.mode),
      server: this.str(obj.server) ?? this.str(nested?.fmg_ip),
      connection_status: connectionStatus,
      registration_status: this.str(obj.registration_status) ?? this.str(nested?.registration_status),
      mgmt_ip: this.str(obj.mgmt_ip) ?? this.str(nested?.fmg_ip),
      mgmt_port: this.num(obj.mgmt_port),
      sn: this.str(obj.sn) ?? this.str(nested?.fmg_serial),
      pending_fortimanager: this.str(obj.pending_fortimanager),
    };
  }

  // ===========================================================================
  // system/fortimanager/status
  // ===========================================================================
  private normalizeFortimanagerStatus(payload: unknown): FortigateFortimanagerStatus[] {
    const rows = this.toArray<Record<string, unknown>>(payload);
    return rows.map(r => ({
      vdom: this.str(r.vdom),
      connection_status: this.str(r.connection_status),
      fortimanager_ip: this.str(r.fortimanager_ip),
      fortimanager_serial: this.str(r.fortimanager_serial),
      registered_with_fortimanager: typeof r.registered_with_fortimanager === 'boolean'
        ? r.registered_with_fortimanager : undefined,
      registration_status: this.str(r.registration_status),
    }));
  }

  // ===========================================================================
  // log/fortianalyzer
  // ===========================================================================
  private normalizeFortianalyzer(payload: unknown): FortigateFortianalyzer[] {
    const rows = this.toArray<Record<string, unknown>>(payload);
    return rows.map(r => ({
      vdom: this.str(r.vdom),
      adom_name: this.str(r.adom_name),
      connection: this.str(r.connection) as FortigateFortianalyzer['connection'],
      device: this.str(r.device),
      registration: this.str(r.registration) as FortigateFortianalyzer['registration'],
      received: this.num(r.received),
      disk: r.disk && typeof r.disk === 'object' ? r.disk as Record<string, number> : undefined,
      log: r.log && typeof r.log === 'object' ? r.log as { rx?: boolean; tx?: boolean } : undefined,
      ips: r.ips && typeof r.ips === 'object' ? r.ips as { rx?: boolean; tx?: boolean } : undefined,
      dlp: r.dlp && typeof r.dlp === 'object' ? r.dlp as { rx?: boolean; tx?: boolean } : undefined,
      quar: r.quar && typeof r.quar === 'object' ? r.quar as { rx?: boolean; tx?: boolean } : undefined,
      license: r.license && typeof r.license === 'object' ? r.license as Record<string, unknown> : undefined,
    }));
  }

  // ===========================================================================
  // web-ui/state
  // ===========================================================================
  private normalizeWebUiState(payload: unknown): FortigateWebUiState | null {
    const obj = this.firstObject<Record<string, unknown>>(payload);
    if (!obj) return null;
    return {
      config_revision: this.num(obj.config_revision),
      config_revisions_enabled: typeof obj.config_revisions_enabled === 'boolean'
        ? obj.config_revisions_enabled : undefined,
      logged_in_user: this.str(obj.logged_in_user),
      max_history_revisions: this.num(obj.max_history_revisions),
      conserve_mode: typeof obj.conserve_mode === 'boolean'
        ? obj.conserve_mode
        : undefined,
      ui: obj.ui && typeof obj.ui === 'object'
        ? (obj.ui as { fortigate_management_mode?: string; language?: string; theme?: string })
        : undefined,
    };
  }

  // ===========================================================================
  // system/performance/status
  //   probe: system_performance_status.go   sample: system-performance-status.jsonnet
  // ===========================================================================
  //
  // Single envelope: results.cpu (with `cores` array) + results.mem.
  // Authoritative for CPU/Mem global percent values.
  //
  private normalizePerformanceStatus(payload: unknown): FortigatePerformanceStatus | null {
    const obj = this.firstObject<Record<string, unknown>>(payload);
    if (!obj) return null;
    const cpu = obj.cpu && typeof obj.cpu === 'object' ? obj.cpu as Record<string, unknown> : {};
    const mem = obj.mem && typeof obj.mem === 'object' ? obj.mem as Record<string, unknown> : {};
    const cores = Array.isArray(cpu.cores)
      ? (cpu.cores as Record<string, unknown>[]).map(c => ({
          user: this.num(c.user),
          system: this.num(c.system),
          nice: this.num(c.nice),
          idle: this.num(c.idle),
          iowait: this.num(c.iowait),
        }))
      : undefined;
    return {
      cpu: {
        user: this.num(cpu.user),
        system: this.num(cpu.system),
        nice: this.num(cpu.nice),
        idle: this.num(cpu.idle),
        iowait: this.num(cpu.iowait),
        cores,
      },
      mem: {
        total: this.num(mem.total),
        used: this.num(mem.used),
        free: this.num(mem.free),
        freeable: this.num(mem.freeable),
      },
    };
  }

  // ===========================================================================
  // system/resource/usage (global + per-vdom)
  //   probe: system_resources_usage.go   sample: usage.jsonnet, usage-vdom.jsonnet
  // ===========================================================================
  //
  // Each metric is an array of rolling samples. We KEEP the array (downstream
  // picks the latest sample as needed). For per-vdom, the outer array is one
  // envelope per VDOM.
  //
  private normalizeResourceUsageGlobal(payload: unknown): FortigateResourceUsage | null {
    const obj = this.firstObject<Record<string, unknown>>(payload);
    if (!obj) return null;
    return this.coerceResourceUsage(obj);
  }

  private normalizeResourceUsagePerVdom(payload: unknown): Map<string, FortigateResourceUsage> {
    const out = new Map<string, FortigateResourceUsage>();
    const rows = this.toArray<Record<string, unknown>>(payload);
    for (const r of rows) {
      const vdom = this.str(r.vdom) || 'root';
      out.set(vdom, this.coerceResourceUsage(r, vdom));
    }
    return out;
  }

  private coerceResourceUsage(obj: Record<string, unknown>, vdom?: string): FortigateResourceUsage {
    const arr = (key: string): FortigateResourceUsage['cpu'] => {
      const v = obj[key];
      if (!Array.isArray(v)) return undefined;
      return (v as Record<string, unknown>[]).map(s => ({ current: this.num(s.current) }));
    };
    return {
      vdom: this.str(obj.vdom) || vdom,
      cpu: arr('cpu'),
      mem: arr('mem'),
      session: arr('session'),
      session6: arr('session6'),
      setuprate: arr('setuprate'),
      pktrate: arr('pktrate'),
      disk: arr('disk'),
      npu_session: arr('npu_session'),
    };
  }

  // ===========================================================================
  // system/vdom-resource (DUAL FORMAT)
  //   probe: system_vdom-resource.go   sample: vdom-resource.jsonnet
  // ===========================================================================
  //
  // FORMAT A (probe testdata, real FortiOS):
  //   results: { cpu, memory, setup_rate, is_deletable,
  //              session: {current_usage, usage_percent, custom_max, ...}, ... }
  //
  // FORMAT B (our simulator):
  //   results: [{ name: 'session', current_usage, custom_max, global_max,
  //               guaranteed, usage_ratio }, ...]
  //
  // After unwrapEnvelope:
  //   Format A is unchanged -- one row per VDOM, where row IS the results
  //     object with both scalars and per-resource sub-objects.
  //   Format B is flattened -- the inner `results` array gets exploded into
  //     per-resource rows tagged with the envelope's `vdom`. Detection:
  //     a Format B row has both `name` (string) and `current_usage` (number).
  //
  // Both shapes are projected into a single FortigateVdomResources record per
  // VDOM with an `objects` map keyed by resource name.
  //
  private normalizeVdomResources(payload: unknown): FortigateVdomResources[] {
    const rows = this.toArray<Record<string, unknown>>(payload);
    const byVdom = new Map<string, FortigateVdomResources>();
    const ensure = (vdom: string): FortigateVdomResources => {
      const existing = byVdom.get(vdom);
      if (existing) return existing;
      const created: FortigateVdomResources = { vdom, objects: {} };
      byVdom.set(vdom, created);
      return created;
    };
    for (const row of rows) {
      const vdom = this.str(row.vdom) || 'root';
      const isFormatB =
        typeof row.name === 'string' &&
        ('current_usage' in row || 'usage_ratio' in row || 'global_max' in row);
      if (isFormatB) {
        const name = this.str(row.name);
        if (!name) continue;
        const entry = ensure(vdom);
        entry.objects[name] = this.coerceVdomResourceObject(row);
        continue;
      }
      // Format A: walk row keys, separating scalars from per-resource objects.
      const entry = ensure(vdom);
      for (const [key, val] of Object.entries(row)) {
        if (key === 'vdom') continue;
        if (key === 'cpu' && typeof val === 'number') {
          entry.cpu = val;
        } else if (key === 'memory' && typeof val === 'number') {
          entry.memory = val;
        } else if (key === 'setup_rate' && typeof val === 'number') {
          entry.setup_rate = val;
        } else if (key === 'is_deletable' && typeof val === 'boolean') {
          entry.is_deletable = val;
        } else if (val && typeof val === 'object' && !Array.isArray(val)) {
          entry.objects[key] = this.coerceVdomResourceObject(val as Record<string, unknown>);
        }
      }
    }
    return [...byVdom.values()];
  }

  private coerceVdomResourceObject(raw: Record<string, unknown>): FortigateVdomResourceObject {
    return {
      current_usage: this.num(raw.current_usage),
      usage_percent: this.num(raw.usage_percent),
      usage_ratio: this.num(raw.usage_ratio),
      custom_max: this.num(raw.custom_max),
      global_max: this.num(raw.global_max),
      guaranteed: this.num(raw.guaranteed),
      id: this.num(raw.id),
    };
  }

  // ===========================================================================
  // VDOM list fallback (cmdb/system/vdom 404 -> derive from cross-vdom payloads)
  // ===========================================================================
  private fillVdomFallback(
    primary: FortigateVdom[],
    sources: Array<{ vdom?: string }>,
  ): FortigateVdom[] {
    if (primary.length > 0) return primary;
    const seen = new Set<string>();
    seen.add('root');
    for (const s of sources) {
      if (s?.vdom) seen.add(s.vdom);
    }
    return [...seen].map(name => ({ name }));
  }

  // ===========================================================================
  // Common helpers
  // ===========================================================================
  private firmwareSupportsHaPeer(s: FortigateSystemStatus | null): boolean {
    if (!s?.version) return false;
    const m = s.version.match(/v?(\d+)\.(\d+)/);
    if (!m) return false;
    const major = parseInt(m[1], 10);
    const minor = parseInt(m[2], 10);
    return major > 7 || (major === 7 && minor >= 4);
  }

  private toArray<T>(value: unknown): T[] {
    if (!value) return [];
    if (Array.isArray(value)) return value as T[];
    if (typeof value === 'object') return [value as T];
    return [];
  }

  private firstObject<T = Record<string, unknown>>(value: unknown): T | null {
    if (!value) return null;
    if (Array.isArray(value)) return (value[0] as T) ?? null;
    if (typeof value === 'object') return value as T;
    return null;
  }

  private str(v: unknown): string | undefined {
    return typeof v === 'string' ? v : undefined;
  }

  private num(v: unknown): number | undefined {
    if (typeof v === 'number') return v;
    if (typeof v === 'string') {
      const n = parseFloat(v);
      return Number.isFinite(n) ? n : undefined;
    }
    return undefined;
  }

  /** First non-empty string among underscore and dashed FortiOS JSON keys. */
  private pickStr(raw: Record<string, unknown>, ...keys: string[]): string | undefined {
    for (const k of keys) {
      const v = raw[k];
      if (v != null && v !== '') return this.str(v);
    }
    return undefined;
  }

  private pickBool(raw: Record<string, unknown>, ...keys: string[]): boolean | undefined {
    for (const k of keys) {
      const v = raw[k];
      if (typeof v === 'boolean') return v;
    }
    return undefined;
  }

  /** First numeric value among underscore/dashed FortiOS JSON keys. */
  private pickNum(raw: Record<string, unknown>, ...keys: string[]): number | undefined {
    for (const k of keys) {
      const v = this.num(raw[k]);
      if (v != null) return v;
    }
    return undefined;
  }

}
