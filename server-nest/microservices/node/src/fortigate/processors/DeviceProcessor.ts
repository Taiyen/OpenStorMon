import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import { StatusMapper } from '../helpers/StatusMapper';
import { InterfaceProcessor } from './InterfaceProcessor';
import {
  BaseProcessor,
  type ArchitectureNode,
  type ConfigurationLayer,
  type HealthSubState,
  type PerformanceLayer,
  type ProcessorHealthOutput,
} from './BaseProcessor';
import type {
  FortigateFetchedData,
  FortigateInterface,
  FortigateNtpStatus,
  FortigateResourceUsage,
  FortigateSystemFirmware,
} from '../Types';
import type { ArchItemInterface } from '@dto/architecture.dto';
import { joinValidIps, joinValidMacs, validIpsFromInterface } from '../helpers/NetworkAddressHelper';
import { UtilityFunctions } from '../../ts-modules/UtilityFunctions';
import type { ServiceLogger } from '../../ts-modules/ServiceLogger';

/**
 * Device-level processor: rolls up CPU / memory / sessions / sensors into a
 * single root ObjectItem and folds management endpoints (NTP, FortiManager,
 * Central Management, FortiAnalyzer, certificates, license) into device
 * configuration properties.
 *
 * Field naming verified against probe parsers and live simulator -- see
 * .cursor/projects/fortigate/07-endpoint-reality.md.
 */
export class DeviceProcessor extends BaseProcessor {
  constructor(
    hostcfgId: string,
    logger: ServiceLogger,
    private readonly hostalias: string,
  ) {
    super(hostcfgId, logger);
  }

  override generateArchitecture(data: FortigateFetchedData): ArchitectureNode[] {
    const itemId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    const status = data.systemStatus;
    const label = this.hostalias;
    const archInterfaces = this.buildArchInterfaces(itemId, data.interfaces || []);
    return [
      ObjectHierarchyHelper.createNode(
        itemId,
        label,
        'device',
        status?.serial || itemId,
        [],
        'fortigate',
        archInterfaces.length > 0 ? archInterfaces : undefined,
      ),
    ];
  }

  override generateConfiguration(data: FortigateFetchedData): ConfigurationLayer {
    const out: ConfigurationLayer = {};
    const id = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    const s = data.systemStatus || {};
    const ntpInfo = this.summarizeNtp(data.ntp);
    const caps = data.capabilities;

    // Sensor rollup
    const alarmsTotal = (data.sensors || []).reduce(
      (acc, sensor) => acc + (sensor.alarm ? 1 : 0),
      0,
    );
    const tempMax = this.computeMaxSensorTemp(data);

    // Certificates summary -- valid_to is Unix epoch seconds.
    const nowEpoch = Math.floor(Date.now() / 1000);
    const thirtyDays = 30 * 24 * 3600;
    let expiringSoon = 0;
    let nextExpiry: number | undefined;
    for (const cert of data.certificates || []) {
      if (cert.valid_to == null) continue;
      const dt = cert.valid_to - nowEpoch;
      if (dt >= 0 && dt < thirtyDays) expiringSoon += 1;
      if (nextExpiry === undefined || cert.valid_to < nextExpiry) {
        nextExpiry = cert.valid_to;
      }
    }

    // FortiManager / FortiAnalyzer / Central management (per-vdom arrays).
    const fmgr = (data.fortimanager || [])[0];
    const faz = (data.fortianalyzer || [])[0];
    const cm = data.centralManagement;

    // License summary (object-map keyed by license type).
    const licenses = data.licenses || {};
    const licenseCount = Object.keys(licenses).length;
    const supportLicense = licenses.support;
    const fw = data.systemFirmware;

    out[id] = {
      hw_type: 'fortigate',
      model: this.str(s.model || s.model_name),
      version: this.str(s.version),
      build: s.build != null ? String(s.build) : '',
      firmware_version: this.formatFirmwareVersion(fw),
      firmware_updates_available: fw != null ? String(fw.updatesAvailable) : '',
      firmware_product: this.str(fw?.product),
      serial: this.str(s.serial),
      hostname: this.str(s.hostname),
      log_disk_status: this.str(s.log_disk_status),
      current_time: this.str(s.current_time),
      ip_address: this.resolveDeviceDisplayIp(data),
      mac_address: this.resolveDeviceMacs(data),
      ha_mode: this.resolveHaMode(data),
      ha_role: this.resolveHaRole(data),
      // NTP
      ntp_servers: ntpInfo.servers,
      ntp_selected: ntpInfo.selected,
      ntp_stratum: ntpInfo.stratum != null ? String(ntpInfo.stratum) : '',
      ntp_synchronized: this.boolStr(ntpInfo.synchronized),
      // Central management / FortiManager / FortiAnalyzer
      central_mgmt_mode: this.str(cm?.mode),
      central_mgmt_status: this.str(cm?.connection_status),
      central_mgmt_server: this.str(cm?.server ?? cm?.mgmt_ip),
      fortimanager_ip: this.str(fmgr?.fortimanager_ip),
      fortimanager_serial: this.str(fmgr?.fortimanager_serial),
      fortimanager_status: this.str(fmgr?.connection_status),
      fortimanager_registration: this.str(fmgr?.registration_status),
      fortianalyzer_device: this.str(faz?.device),
      fortianalyzer_status: this.str(faz?.connection),
      fortianalyzer_registration: this.str(faz?.registration),
      // Licenses
      license_count: String(licenseCount),
      support_license_status: this.str(supportLicense?.status),
      support_license_expires_iso: this.str(supportLicense?.expires_iso),
      vdom_used: licenses.vdom?.vdoms_used != null ? String(licenses.vdom.vdoms_used) : '',
      vdom_max: licenses.vdom?.vdoms_max != null ? String(licenses.vdom.vdoms_max) : '',
      // Certificates
      cert_count: String((data.certificates || []).length),
      cert_expiring_soon: String(expiringSoon),
      cert_next_expiry: nextExpiry != null ? new Date(nextExpiry * 1000).toISOString() : '',
      // Sensors
      sensor_alarms: String(alarmsTotal),
      sensor_temp_max: tempMax != null ? String(tempMax) : '',
      // Capability flags (used by menu / UI)
      has_vpn: this.boolStr(caps.hasVpn),
      has_ssl_vpn: this.boolStr(caps.hasSslVpn),
      has_sdwan: this.boolStr(caps.hasSdwan),
      has_link_monitor: this.boolStr(caps.hasLinkMonitor),
      has_bgp: this.boolStr(caps.hasBgp),
      has_ospf: this.boolStr(caps.hasOspf),
      has_ha: this.boolStr(caps.hasHA),
      has_fortiswitch: this.boolStr(caps.hasFortiSwitch),
      has_fortiap: this.boolStr(caps.hasFortiAP),
    };
    return out;
  }

  override generateHealthStatus(data: FortigateFetchedData): ProcessorHealthOutput {
    const id = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    const label = this.hostalias;
    const cpu = StatusMapper.sanitizePercent(this.computeCpuTotalPercent(data));
    const mem = StatusMapper.sanitizePercent(this.computeMemoryPercent(data));
    const alarms = (data.sensors || []).reduce((acc, s) => acc + (s.alarm ? 1 : 0), 0);
    const sessionsUtil = StatusMapper.sanitizePercent(
      this.computeSessionsUsedPercentEstimated(data, this.computeSessionsTotal(data)),
    );
    const conserveMode = (data.vpnSslStats || []).some(s => s.conserve_mode === true)
      || data.webUiState?.conserve_mode === true;
    const subStates: HealthSubState[] = [];

    const cpuState = StatusMapper.mapThreshold(cpu, 80, 90, 'CPU', '%');
    subStates.push({
      category: 'system',
      key: 'cpu',
      label: 'CPU',
      status: cpuState.status,
      reason: cpuState.reason,
      value: cpu ?? undefined,
    });

    const memState = StatusMapper.mapThreshold(mem, 80, 90, 'Memory', '%');
    subStates.push({
      category: 'system',
      key: 'memory',
      label: 'Memory',
      status: memState.status,
      reason: memState.reason,
      value: mem ?? undefined,
    });

    const conserveState = StatusMapper.mapConserveMode(conserveMode, mem);
    subStates.push({
      category: 'system',
      key: 'conserve',
      label: 'Conserve Mode',
      status: conserveState.status,
      reason: conserveState.reason,
    });

    const sensorState =
      alarms > 0
        ? { status: 'error' as const, reason: `Sensor alarms: ${alarms}` }
        : { status: 'ok' as const, reason: '' };
    subStates.push({
      category: 'system',
      key: 'sensor_alarm',
      label: 'Sensors',
      status: sensorState.status,
      reason: sensorState.reason,
      value: alarms,
    });

    // No session limit from the API (custom_max/global_max are 0) — skip the
    // check entirely. Don't show Unknown, and don't touch the device status.
    if (sessionsUtil != null) {
      const sessionState = StatusMapper.mapSessionUtilization(sessionsUtil);
      subStates.push({
        category: 'sessions',
        key: 'session_util',
        label: 'Session Utilization',
        status: sessionState.status,
        reason: sessionState.reason,
        value: sessionsUtil,
      });

      const exhaustedState = sessionsUtil >= 95
        ? { status: 'error' as const, reason: `Sessions exhausted risk: ${sessionsUtil.toFixed(1)}%` }
        : { status: 'ok' as const, reason: '' };
      subStates.push({
        category: 'sessions',
        key: 'session_exhausted',
        label: 'Session Exhaustion',
        status: exhaustedState.status,
        reason: exhaustedState.reason,
        value: sessionsUtil,
      });
    }

    let overall: ProcessorHealthOutput['statuses'][number]['status'] = 'ok';
    const reasons: string[] = [];
    for (const item of subStates) {
      overall = StatusMapper.escalate(overall, item.status);
      if (item.status !== 'ok' && item.reason) reasons.push(item.reason);
    }
    return {
      statuses: [{ item_id: id, label, status: overall, data: reasons.join(', ') }],
      data: { [id]: this.hsEntryWithItems(label, subStates) },
    };
  }

  override generatePerformance(data: FortigateFetchedData, timestamp: number): PerformanceLayer {
    const perf: PerformanceLayer = {};
    const id = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    const ps = data.performanceStatus;
    const psCpu = ps?.cpu;
    const psMem = ps?.mem;
    const cpuTotal = this.computeCpuTotalPercent(data);
    const memPct = this.computeMemoryPercent(data);
    const sessionsTotal = this.computeSessionsTotal(data);
    const sessionsUsedPercentEstimated = this.computeSessionsUsedPercentEstimated(data, sessionsTotal);
    const setupRate = this.lastSampleValue(data.resourceUsageGlobal?.setuprate);

    const sessionsIpv4 = this.lastSampleValue(data.resourceUsageGlobal?.session);
    const sessionsIpv6 = this.lastSampleValue(data.resourceUsageGlobal?.session6);

    // SSL VPN aggregates: sum across VDOMs from vpn/ssl/stats. Each entry's
    // `current` carries {users, tunnels, connections}. Some firmware return
    // a single non-VDOM-keyed entry; others return one per VDOM -- summing
    // is correct for both shapes.
    let sslUsers: number | null = null;
    let sslTunnels: number | null = null;
    let sslConnections: number | null = null;
    for (const stats of data.vpnSslStats || []) {
      const cur = stats?.current;
      if (cur?.users != null) sslUsers = (sslUsers ?? 0) + cur.users;
      if (cur?.tunnels != null) sslTunnels = (sslTunnels ?? 0) + cur.tunnels;
      if (cur?.connections != null) sslConnections = (sslConnections ?? 0) + cur.connections;
    }

    this.addPerf(perf, 'device', id, timestamp, {
      cpu_usage: cpuTotal,
      memory_used_percent: memPct,
      sessions_total: sessionsTotal,
      ipv4_sessions_total: sessionsIpv4,
      ipv6_sessions_total: sessionsIpv6,
      sessions_used_percent: sessionsUsedPercentEstimated,
      setup_rate: setupRate,
      ssl_users: sslUsers,
      ssl_tunnels: sslTunnels,
      ssl_connections: sslConnections,
      // performance/status returns 0..100 percent values. Pass through as
      // percent (matches `metricTypes.percent` in Lan.ts) so the CPU
      // breakdown stacked-area sums to 100%.
      cpu_user: psCpu?.user ?? null,
      cpu_system: psCpu?.system ?? null,
      // Idle as the remainder so the stacked CPU chart always totals 100%.
      // FortiOS also reports nice/irq modes we don't plot; folding them into
      // Idle keeps user + system + iowait + idle === 100.
      cpu_idle: this.computeIdleFill(psCpu),
      cpu_wait: psCpu?.iowait ?? null,
      // performance/status mem values are bytes on real FortiGate (probe
      // emits *_bytes Prometheus names directly). Record raw.
      memory_used: psMem?.used ?? null,
      memory_free: psMem?.free ?? null,
      memory_freeable: psMem?.freeable ?? null,
      sensor_temperature: this.computeMaxSensorTemp(data),
      sensor_alarms_total: (data.sensors || []).reduce((acc, s) => acc + (s.alarm ? 1 : 0), 0),
    });
    return perf;
  }

  // -------------------- Internals --------------------

  /**
   * CPU percent rollup. Prefer `performance/status` (instantaneous totals);
   * fall back to the most recent `resource/usage` sample (last entry of the
   * rolling array carries the freshest `current` value).
   */
  private computeCpuTotalPercent(data: FortigateFetchedData): number | null {
    const ps = data.performanceStatus?.cpu;
    if (ps?.user != null || ps?.system != null || ps?.iowait != null) {
      // Busy = user + system + iowait, the exact complement of the Idle slice
      // (idle = 100 - busy). Keeps the "CPU %" line consistent with the stacked
      // CPU chart and with the per-core usage definition.
      return Math.max(0, Math.min(100, (ps?.user || 0) + (ps?.system || 0) + (ps?.iowait || 0)));
    }
    return this.lastSampleValue(data.resourceUsageGlobal?.cpu);
  }

  /**
   * Idle slice for the stacked CPU chart, computed as the remainder so the
   * bands (IO Wait + System + User + Idle) always total 100%. FortiOS also
   * reports nice/irq modes we don't plot individually; folding them into Idle
   * avoids a visual gap at the top of the stack.
   */
  private computeIdleFill(psCpu?: { user?: number | null; system?: number | null; iowait?: number | null; idle?: number | null }): number | null {
    if (!psCpu) return null;
    if (psCpu.user == null && psCpu.system == null && psCpu.iowait == null && psCpu.idle == null) return null;
    const busy = (psCpu.user ?? 0) + (psCpu.system ?? 0) + (psCpu.iowait ?? 0);
    return Math.max(0, Math.min(100, 100 - busy));
  }

  /**
   * Memory used percent. Prefer `performance/status` totals; fall back to the
   * rolling `resource/usage` sample which already comes as a percent (0..100).
   */
  private computeMemoryPercent(data: FortigateFetchedData): number | null {
    const psMem = data.performanceStatus?.mem;
    if (psMem) {
      const used = psMem.used;
      const free = psMem.free;
      const total = psMem.total;
      if (used != null && total != null && total > 0) return (used / total) * 100;
      if (used != null && free != null && used + free > 0) return (used / (used + free)) * 100;
    }
    return this.lastSampleValue(data.resourceUsageGlobal?.mem);
  }

  /**
   * Active session count. Sourced from `resource/usage` (`session` array
   * contains rolling samples). Falls back to summing per-vdom session
   * `current_usage` from `vdom-resource`.
   */
  private computeSessionsTotal(data: FortigateFetchedData): number | null {
    const live = this.lastSampleValue(data.resourceUsageGlobal?.session);
    if (live != null) return live;
    if (data.vdomResources?.length) {
      let total = 0;
      let any = false;
      for (const v of data.vdomResources) {
        const sess = v.objects?.session;
        if (sess?.current_usage != null) {
          total += sess.current_usage;
          any = true;
        }
      }
      if (any) return total;
    }
    return null;
  }

  /**
   * Session capacity utilization estimate at device scope.
   * Null when the API gives no limit — HS then omits the session checks.
   *
   * FortiOS mixes per-VDOM custom limits with shared/global pools, so this is
   * intentionally a heuristic:
   * - sum custom-limited VDOM capacities (`custom_max`)
   * - for shared VDOMs use one shared cap (max of `global_max` / inferred cap)
   * - divide active sessions by the estimated total capacity
   */
  private computeSessionsUsedPercentEstimated(
    data: FortigateFetchedData,
    sessionsTotal: number | null,
  ): number | null {
    if (sessionsTotal == null || sessionsTotal < 0) return null;
    let customMaxSum = 0;
    let sharedGlobalMax = 0;
    let sharedInferredMax = 0;
    let hasAnyCapacityHint = false;

    for (const v of data.vdomResources || []) {
      const sess = v.objects?.session;
      if (!sess) continue;

      const current = typeof sess.current_usage === 'number' ? sess.current_usage : null;
      if (sess.custom_max != null && sess.custom_max > 0) {
        customMaxSum += sess.custom_max;
        hasAnyCapacityHint = true;
        continue;
      }

      if (sess.global_max != null && sess.global_max > 0) {
        sharedGlobalMax = Math.max(sharedGlobalMax, sess.global_max);
        hasAnyCapacityHint = true;
      }

      if (
        current != null &&
        sess.usage_percent != null &&
        sess.usage_percent > 0 &&
        sess.usage_percent <= 100
      ) {
        const inferred = current / (sess.usage_percent / 100);
        if (Number.isFinite(inferred) && inferred > 0) {
          sharedInferredMax = Math.max(sharedInferredMax, inferred);
          hasAnyCapacityHint = true;
        }
      }
    }

    const sharedCapacity = Math.max(sharedGlobalMax, sharedInferredMax);
    const estimatedCapacity = customMaxSum + sharedCapacity;
    if (!hasAnyCapacityHint || estimatedCapacity <= 0) return null;

    return Math.min(100, (sessionsTotal / estimatedCapacity) * 100);
  }

  private lastSampleValue(arr: FortigateResourceUsage['cpu']): number | null {
    if (!Array.isArray(arr) || arr.length === 0) return null;
    const sample = arr[arr.length - 1];
    return typeof sample?.current === 'number' ? sample.current : null;
  }

  private computeMaxSensorTemp(data: FortigateFetchedData): number | null {
    const temps = (data.sensors || [])
      .filter(s => (s.type || '').toLowerCase().includes('temp') && s.value != null)
      .map(s => s.value as number);
    if (!temps.length) return null;
    return Math.max(...temps);
  }

  private summarizeNtp(ntpRows: FortigateNtpStatus[] | undefined): {
    servers: string;
    selected: string;
    stratum: number | undefined;
    synchronized: boolean;
  } {
    const first = ntpRows?.[0];
    if (!first) return { servers: '', selected: '', stratum: undefined, synchronized: false };
    const list = first.ntp_server || [];
    const servers = list
      .map(s => s.ntp_server || s.ip || '')
      .filter(s => s)
      .join(', ');
    const selectedEntry = list.find(s => s.selected === 1 || s.selected === true);
    return {
      servers,
      selected: selectedEntry?.ntp_server || selectedEntry?.ip || first.server || '',
      stratum: selectedEntry?.stratum,
      synchronized: first.synchronized === true || first.ntpsync === true,
    };
  }

  /** Single IP for Summary / overview (mgmt preferred, else first assigned). */
  private resolveDeviceDisplayIp(data: FortigateFetchedData): string {
    const ifaces = data.interfaces || [];
    const mgmt = ifaces.find(i => /mgmt/i.test(i.name || '') && i.ip?.trim());
    const candidate = mgmt?.ip ?? ifaces.find(i => i.ip?.trim())?.ip;
    return joinValidIps([candidate]);
  }

  /** All valid interface MACs on the device (comma-separated). */
  private resolveDeviceMacs(data: FortigateFetchedData): string {
    const ifaces = data.interfaces || [];
    return joinValidMacs(ifaces.map(i => i.mac));
  }

  /**
   * Path B search index: attach validated interface rows to the device
   * architecture node so ConfigurationController.saveItemInterfaces runs.
   */
  private buildArchInterfaces(deviceItemId: string, ifaces: FortigateInterface[]): ArchItemInterface[] {
    const byMac = new Map<string, ArchItemInterface>();
    for (const iface of ifaces) {
      const mac = UtilityFunctions.normalizeMAC(iface.mac);
      if (!mac) continue;
      const ips = validIpsFromInterface(iface.ip);
      if (ips.length === 0) continue;
      const key = `${deviceItemId}:${mac}`;
      if (byMac.has(key)) continue;
      byMac.set(key, {
        item_id: deviceItemId,
        interface_name: iface.name || iface.alias || mac,
        interface_item_id: InterfaceProcessor.itemIdFor(this.hostcfgId, iface),
        mac,
        ips,
      });
    }
    return [...byMac.values()];
  }

  /** Zabbix-style label from `monitor/system/firmware` current block. */
  private formatFirmwareVersion(fw: FortigateSystemFirmware | null | undefined): string {
    if (!fw) return '';
    const product = this.str(fw.product);
    const version = this.str(fw.version);
    const build = fw.build != null ? String(fw.build) : '';
    if (!product && !version && !build) return '';
    const parts: string[] = [];
    if (product) parts.push(product);
    if (version) parts.push(version);
    if (build) parts.push(`build${build}`);
    return parts.join(' ');
  }

  private resolveHaMode(data: FortigateFetchedData): string {
    const mode = data.haConfig?.mode?.trim();
    if (mode) return mode;
    return (data.ha?.length ?? 0) > 1 ? 'cluster' : 'standalone';
  }

  /** Local cluster role from ha-checksums matched to this device's serial. */
  private resolveHaRole(data: FortigateFetchedData): string {
    const serial = data.systemStatus?.serial;
    if (!serial || this.resolveHaMode(data) === 'standalone') return '';
    const checksum = (data.haChecksums || []).find(c => c.serial_no === serial);
    if (!checksum) return '';
    const isMaster = checksum.is_root_master === true || checksum.is_root_master === 1;
    return isMaster ? 'Primary' : 'Secondary';
  }
}
