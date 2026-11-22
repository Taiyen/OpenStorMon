import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import { StatusMapper } from '../helpers/StatusMapper';
import {
  BaseProcessor,
  type ArchitectureNode,
  type ConfigurationLayer,
  type HealthSubState,
  type PerformanceLayer,
  type ProcessorHealthOutput,
} from './BaseProcessor';
import type { ServiceLogger } from '../../ts-modules/ServiceLogger';
import type { F5FetchedData } from '../Types';
import { F5_CPU_THRESHOLDS, F5_MEMORY_THRESHOLDS } from '../F5Constants';

/**
 * Device-level processor: owns the root device ObjectItem (previously
 * created ad-hoc in FetchTask) and rolls up memory + overall CPU into
 * device-level performance/health, mirroring FortiGate's DeviceProcessor.
 */
export class DeviceProcessor extends BaseProcessor {
  constructor(
    hostcfgId: string,
    logger: ServiceLogger,
    private readonly hostalias: string,
  ) {
    super(hostcfgId, logger);
  }

  override generateArchitecture(): ArchitectureNode[] {
    const itemId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    return [ObjectHierarchyHelper.createNode(itemId, this.hostalias, 'device', this.hostcfgId, [])];
  }

  override generateHealthStatus(data: F5FetchedData): ProcessorHealthOutput {
    const id = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    const cpuUsage = this.overallCpuUsage(data);
    const memPercent = data.memory?.usedPercent;

    const cpuState = StatusMapper.mapThreshold(cpuUsage, F5_CPU_THRESHOLDS.warning, F5_CPU_THRESHOLDS.error, 'CPU', '%');
    const memState = StatusMapper.mapThreshold(memPercent, F5_MEMORY_THRESHOLDS.warning, F5_MEMORY_THRESHOLDS.error, 'Memory', '%');
    const sync = data.syncStatus;
    const syncReason = [sync?.status, ...(sync?.details ?? [])].filter(Boolean).join(', ');
    const syncState = StatusMapper.mapColorStatus(sync?.color, syncReason || undefined);
    const status = StatusMapper.escalate(StatusMapper.escalate(cpuState.status, memState.status), syncState.status);
    const reason = [cpuState, memState, syncState]
      .filter(s => s.status !== 'ok' && s.reason)
      .map(s => s.reason)
      .join(', ');

    const subStates: HealthSubState[] = [
      { category: 'system', key: 'cpu', label: 'CPU', status: cpuState.status, reason: cpuState.reason, value: cpuUsage ?? undefined },
      { category: 'system', key: 'memory', label: 'Memory', status: memState.status, reason: memState.reason, value: memPercent ?? undefined },
      { category: 'system', key: 'ha_sync', label: 'HA Sync', status: syncState.status, reason: syncState.reason },
    ];

    return {
      statuses: [{ item_id: id, label: this.hostalias, status, data: reason }],
      data: { [id]: this.hsEntryWithItems(this.hostalias, subStates) },
    };
  }

  override generateConfiguration(data: F5FetchedData): ConfigurationLayer {
    const id = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    const v = data.version;
    const cm = data.cmDevice;
    return {
      [id]: {
        product: this.str(v?.product),
        title: this.str(v?.title),
        version: this.str(v?.version),
        build: this.str(v?.build),
        edition: this.str(v?.edition),
        // From /mgmt/tm/cm/device - property names match FortiGate's own
        // device configuration convention (hostname/ip_address/ha_role) so
        // any generic cross-vendor tooling keyed on those names still works.
        hostname: this.str(cm?.hostname),
        ip_address: this.str(cm?.managementIp),
        model: this.str(cm?.marketingName),
        serial: this.str(cm?.serial),
        platform_id: this.str(cm?.platformId),
        ha_role: this.str(cm?.failoverState),
        total_ports: this.str(data.interfaces.length),
        sysLocation: this.str(cm?.location),
      },
    };
  }

  override generatePerformance(data: F5FetchedData, timestamp: number): PerformanceLayer {
    const perf: PerformanceLayer = {};
    const id = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    const mem = data.memory;
    const p = data.performance;
    this.addPerf(perf, 'device', id, timestamp, {
      cpu_usage: this.overallCpuUsage(data),
      memory_used_percent: mem?.usedPercent,
      memory_total: mem?.totalBytes,
      memory_used: mem?.usedBytes,
      memory_free: mem?.freeBytes,
      swap_used: mem?.swapUsedBytes,
      swap_free: mem?.swapFreeBytes,
      client_connections: p?.clientConnAvg,
      client_connections_max: p?.clientConnMax,
      server_connections: p?.serverConnAvg,
      server_connections_max: p?.serverConnMax,
      bits_data_in: p?.dataInAvg,
      bits_data_in_max: p?.dataInMax,
      bits_data_out: p?.dataOutAvg,
      bits_data_out_max: p?.dataOutMax,
      http_requests: p?.httpRequestsAvg,
      http_requests_max: p?.httpRequestsMax,
    });
    return perf;
  }

  /** Average usage across all cores, so multi-core BIG-IPs get one device-level number. */
  private overallCpuUsage(data: F5FetchedData): number | undefined {
    const usages = data.cpuCores.map(c => c.usage).filter((v): v is number => v != null);
    if (!usages.length) return undefined;
    return usages.reduce((sum, v) => sum + v, 0) / usages.length;
  }
}
