import type { ServiceLogger } from '../ts-modules/ServiceLogger';
import { ObjectHierarchyHelper } from './helpers/ObjectHierarchyHelper';
import { CounterStateManager } from './helpers/CounterStateManager';
import {
  type ArchitectureNode,
  type ConfigurationLayer,
  type HealthStatusEntry,
  type HealthStatusItem,
  type PerformanceLayer,
} from './processors/BaseProcessor';
import { NodeProcessor } from './processors/NodeProcessor';
import { PoolProcessor } from './processors/PoolProcessor';
import { PoolMemberProcessor } from './processors/PoolMemberProcessor';
import { VirtualServerProcessor } from './processors/VirtualServerProcessor';
import { VirtualAddressProcessor } from './processors/VirtualAddressProcessor';
import { DeviceProcessor } from './processors/DeviceProcessor';
import { CpuCoreProcessor } from './processors/CpuCoreProcessor';
import { PhysicalProcessor } from './processors/PhysicalProcessor';
import { PortchannelProcessor } from './processors/PortchannelProcessor';
import { VlanProcessor } from './processors/VlanProcessor';
import type { F5CounterSnapshot, F5FetchedData } from './Types';

/** Output bundle emitted by `collectAll()`; consumed by FetchTask save phase. */
export interface AggregatedOutput {
  arch: ArchitectureNode[];
  health: { statuses: HealthStatusItem[]; data: Record<string, HealthStatusEntry> };
  config: ConfigurationLayer;
  perf: { f5loadbalancer: PerformanceLayer };
  /** Counter snapshot taken during this fetch; persist via saveData for next fetch's rate calc. */
  counters: F5CounterSnapshot;
}

/**
 * Stitches the F5 processors into a single output for FetchTask. Trimmed
 * from FortiGate's MetricsAggregator: no capability gating (every processor
 * always runs - F5 has no per-device feature-flag equivalent to FortiGate's
 * hasVpn/hasBgp/...). A shared `CounterStateManager` (same as FortiGate's)
 * converts the per-item cumulative counters (bits in/out, total connections)
 * into per-second rates.
 */
export class MetricsAggregator {
  private readonly device: DeviceProcessor;
  private readonly cpuCore: CpuCoreProcessor;
  private readonly node: NodeProcessor;
  private readonly pool: PoolProcessor;
  private readonly poolMember: PoolMemberProcessor;
  private readonly virtualServer: VirtualServerProcessor;
  private readonly virtualAddress: VirtualAddressProcessor;
  private readonly physical: PhysicalProcessor;
  private readonly portchannel: PortchannelProcessor;
  private readonly vlan: VlanProcessor;

  constructor(
    private readonly hostcfgId: string,
    private readonly alias: string,
    private readonly logger: ServiceLogger,
  ) {
    this.device = new DeviceProcessor(hostcfgId, logger, alias);
    this.cpuCore = new CpuCoreProcessor(hostcfgId, logger);
    this.node = new NodeProcessor(hostcfgId, logger);
    this.pool = new PoolProcessor(hostcfgId, logger);
    this.poolMember = new PoolMemberProcessor(hostcfgId, logger);
    this.virtualServer = new VirtualServerProcessor(hostcfgId, logger);
    this.virtualAddress = new VirtualAddressProcessor(hostcfgId, logger);
    this.physical = new PhysicalProcessor(hostcfgId, logger);
    this.portchannel = new PortchannelProcessor(hostcfgId, logger);
    this.vlan = new VlanProcessor(hostcfgId, logger);
  }

  collectAll(data: F5FetchedData, previousCounters?: F5CounterSnapshot | null): AggregatedOutput {
    const processors = [
      this.device, this.cpuCore, this.node, this.pool, this.poolMember, this.virtualServer, this.virtualAddress,
      this.physical, this.portchannel, this.vlan,
    ];
    const arch: ArchitectureNode[] = [];
    const statuses: HealthStatusItem[] = [];
    const hsData: Record<string, HealthStatusEntry> = {};
    const config: ConfigurationLayer = {};
    const perf: { f5loadbalancer: PerformanceLayer } = { f5loadbalancer: {} };
    const ts = Math.floor(Date.now() / 1000);

    // Single rate engine shared across all processors.
    const counterMgr = new CounterStateManager(this.logger, ts);
    counterMgr.loadPrevious(previousCounters ?? null);
    for (const p of processors) {
      p.setCounterManager(counterMgr);
    }

    for (const p of processors) {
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
    for (const p of processors) {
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
    for (const p of processors) {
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
    for (const p of processors) {
      try {
        const out = p.generatePerformance(data, ts);
        for (const [subsystem, items] of Object.entries(out)) {
          if (!perf.f5loadbalancer[subsystem]) perf.f5loadbalancer[subsystem] = {};
          for (const [itemId, byTs] of Object.entries(items)) {
            if (!perf.f5loadbalancer[subsystem][itemId]) perf.f5loadbalancer[subsystem][itemId] = {};
            Object.assign(perf.f5loadbalancer[subsystem][itemId], byTs);
          }
        }
      } catch (err) {
        this.logger.error(
          `${p.constructor.name}.generatePerformance failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    return { arch, health: { statuses, data: hsData }, config, perf, counters: counterMgr.getSnapshot() };
  }
}
