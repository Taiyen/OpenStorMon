import type { ServiceLogger } from '../ts-modules/ServiceLogger';
import { ObjectHierarchyHelper } from './helpers/ObjectHierarchyHelper';
import { CounterStateManager } from './helpers/CounterStateManager';
import {
  BaseProcessor,
  type ArchitectureNode,
  type ConfigurationLayer,
  type HealthStatusEntry,
  type HealthStatusItem,
  type PerformanceLayer,
} from './processors/BaseProcessor';
import { DeviceProcessor } from './processors/DeviceProcessor';
import { VdomProcessor } from './processors/VdomProcessor';
import { InterfaceProcessor } from './processors/InterfaceProcessor';
import { VpnTunnelProcessor } from './processors/VpnTunnelProcessor';
import { SdwanMemberProcessor } from './processors/SdwanMemberProcessor';
import { LinkMonitorProcessor } from './processors/LinkMonitorProcessor';
import { BgpNeighborProcessor } from './processors/BgpNeighborProcessor';
import { OspfNeighborProcessor } from './processors/OspfNeighborProcessor';
import { HaMemberProcessor } from './processors/HaMemberProcessor';
import { ManagedSwitchProcessor } from './processors/ManagedSwitchProcessor';
import { ManagedSwitchPortProcessor } from './processors/ManagedSwitchPortProcessor';
import { ManagedApProcessor } from './processors/ManagedApProcessor';
import { SensorProcessor } from './processors/SensorProcessor';
import { CpuCoreProcessor } from './processors/CpuCoreProcessor';
import type { FortigateCapabilities, FortigateCounterSnapshot, FortigateFetchedData } from './Types';
import {
  rollupFortigatePhysicalToDevice,
  rollupFortiswitchPortsToDevice,
} from './helpers/DevicePerfRollup';

/** Output bundle emitted by `collectAll()`; consumed by FetchTask save phase. */
export interface AggregatedOutput {
  arch: ArchitectureNode[];
  health: { statuses: HealthStatusItem[]; data: Record<string, HealthStatusEntry> };
  config: ConfigurationLayer;
  /**
   * Performance grouped by target hw_type — top-level keys go directly to
   * the `metrics.controller.ts /api/metrics/v3/data/store` payload. Each
   * processor declares its destination via `OUTPUT_HW_TYPE`.
   */
  perf: {
    fortigate: PerformanceLayer;
    fortiswitch: PerformanceLayer;
  };
  /** Counter snapshot taken during this fetch; persist via saveData. */
  counters: FortigateCounterSnapshot;
}

/**
 * Stitches the 12 per-subsystem processors into a single output for FetchTask.
 *
 * Capability gating is applied per subsystem:
 *  - vpn-tunnel       skipped when !hasVpn && !hasSslVpn
 *  - sdwan-member     skipped when !hasSdwan
 *  - link-monitor     skipped when !hasLinkMonitor
 *  - bgp-neighbor     skipped when !hasBgp
 *  - ospf-neighbor    skipped when !hasOspf
 *  - ha-member        skipped when !hasHA
 *  - managed-switch   skipped when !hasFortiSwitch
 *  - managed-ap       skipped when !hasFortiAP
 *
 * Device, vdom and interface always run -- they are universal.
 */
export class MetricsAggregator {
  private readonly device: DeviceProcessor;
  private readonly vdom: VdomProcessor;
  private readonly iface: InterfaceProcessor;
  private readonly vpn: VpnTunnelProcessor;
  private readonly sdwan: SdwanMemberProcessor;
  private readonly linkMon: LinkMonitorProcessor;
  private readonly bgp: BgpNeighborProcessor;
  private readonly ospf: OspfNeighborProcessor;
  private readonly ha: HaMemberProcessor;
  private readonly managedSwitch: ManagedSwitchProcessor;
  private readonly managedSwitchPort: ManagedSwitchPortProcessor;
  private readonly managedAp: ManagedApProcessor;
  private readonly sensor: SensorProcessor;
  private readonly cpuCore: CpuCoreProcessor;

  constructor(
    private readonly hostcfgId: string,
    private readonly alias: string,
    private readonly logger: ServiceLogger,
  ) {
    ObjectHierarchyHelper.setLogger(logger);
    this.device = new DeviceProcessor(hostcfgId, logger, alias);
    this.vdom = new VdomProcessor(hostcfgId, logger);
    this.iface = new InterfaceProcessor(hostcfgId, logger);
    this.vpn = new VpnTunnelProcessor(hostcfgId, logger);
    this.sdwan = new SdwanMemberProcessor(hostcfgId, logger);
    this.linkMon = new LinkMonitorProcessor(hostcfgId, logger);
    this.bgp = new BgpNeighborProcessor(hostcfgId, logger);
    this.ospf = new OspfNeighborProcessor(hostcfgId, logger);
    this.ha = new HaMemberProcessor(hostcfgId, logger);
    this.managedSwitch = new ManagedSwitchProcessor(hostcfgId, logger);
    this.managedSwitchPort = new ManagedSwitchPortProcessor(hostcfgId, logger);
    this.managedAp = new ManagedApProcessor(hostcfgId, logger);
    this.sensor = new SensorProcessor(hostcfgId, logger);
    this.cpuCore = new CpuCoreProcessor(hostcfgId, logger);
  }

  collectAll(data: FortigateFetchedData, previousCounters?: FortigateCounterSnapshot | null): AggregatedOutput {
    const enabled = this.activeProcessors(data.capabilities);
    const arch: ArchitectureNode[] = [];
    const statuses: HealthStatusItem[] = [];
    const hsData: Record<string, HealthStatusEntry> = {};
    const config: ConfigurationLayer = {};
    const perf: { fortigate: PerformanceLayer; fortiswitch: PerformanceLayer } = {
      fortigate: {},
      fortiswitch: {},
    };
    const ts = data.fetchTimestamp || Math.floor(Date.now() / 1000);

    // Wire a single rate engine; share across all processors so
    // cross-subsystem rates (rare) would still work.
    const counterMgr = new CounterStateManager(this.logger, ts);
    counterMgr.loadPrevious(previousCounters ?? null);
    for (const p of enabled) {
      p.setCounterManager(counterMgr);
    }

    for (const p of enabled) {
      try {
        const nodes = p.generateArchitecture(data);
        if (nodes?.length) arch.push(...nodes);
      } catch (err) {
        this.logger.error(
          `${p.constructor.name}.generateArchitecture failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    for (const node of arch) {
      node.hostcfg_id = this.hostcfgId;
    }
    for (const p of enabled) {
      try {
        const out = p.generateHealthStatus(data);
        if (out.statuses?.length) statuses.push(...out.statuses);
        Object.assign(hsData, out.data);
      } catch (err) {
        this.logger.error(
          `${p.constructor.name}.generateHealthStatus failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    for (const p of enabled) {
      try {
        const out = p.generateConfiguration(data);
        for (const [k, v] of Object.entries(out)) {
          if (!config[k]) config[k] = {};
          Object.assign(config[k], v);
        }
      } catch (err) {
        this.logger.error(
          `${p.constructor.name}.generateConfiguration failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    for (const p of enabled) {
      try {
        const ctor = p.constructor as typeof BaseProcessor & { OUTPUT_HW_TYPE?: string };
        const bucket = ctor.OUTPUT_HW_TYPE === 'fortiswitch' ? perf.fortiswitch : perf.fortigate;
        const out = p.generatePerformance(data, ts);
        for (const [subsystem, items] of Object.entries(out)) {
          if (!bucket[subsystem]) bucket[subsystem] = {};
          for (const [itemId, byTs] of Object.entries(items)) {
            if (!bucket[subsystem][itemId]) bucket[subsystem][itemId] = {};
            Object.assign(bucket[subsystem][itemId], byTs);
          }
        }
      } catch (err) {
        this.logger.error(
          `${p.constructor.name}.generatePerformance failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    rollupFortigatePhysicalToDevice(perf.fortigate, this.hostcfgId, ts);
    rollupFortiswitchPortsToDevice(perf.fortiswitch, arch, ts);

    this.logger.debug(
      `Aggregated: arch=${arch.length}, statuses=${statuses.length}, conf=${Object.keys(config).length}, perf.fortigate.subsystems=${Object.keys(perf.fortigate).length}, perf.fortiswitch.subsystems=${Object.keys(perf.fortiswitch).length}`,
      1,
    );
    return {
      arch,
      health: { statuses, data: hsData },
      config,
      perf,
      counters: counterMgr.getSnapshot(),
    };
  }

  private activeProcessors(caps: FortigateCapabilities): BaseProcessor[] {
    // Sensor is always active -- on FortiGate-VM it produces zero items
    // (empty sensor list from the API), which is fine.
    const out: BaseProcessor[] = [this.device, this.vdom, this.iface, this.sensor, this.cpuCore];
    if (caps.hasVpn || caps.hasSslVpn) out.push(this.vpn);
    if (caps.hasSdwan) out.push(this.sdwan);
    if (caps.hasLinkMonitor) out.push(this.linkMon);
    if (caps.hasBgp) out.push(this.bgp);
    if (caps.hasOspf) out.push(this.ospf);
    if (caps.hasHA) out.push(this.ha);
    if (caps.hasFortiSwitch) {
      out.push(this.managedSwitch);
      out.push(this.managedSwitchPort);
    }
    if (caps.hasFortiAP) out.push(this.managedAp);
    return out;
  }
}
