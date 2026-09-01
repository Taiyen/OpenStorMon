import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import {
  BaseProcessor,
  type ArchitectureNode,
  type ConfigurationLayer,
  type PerformanceLayer,
  type ProcessorHealthOutput,
} from './BaseProcessor';
import type { FortigateFetchedData, FortigatePerformanceCpuCore } from '../Types';

/**
 * Per-core CPU processor fed by `system/performance/status -> cpu.cores[]`.
 * Creates one item per core under the FortiGate device.
 */
export class CpuCoreProcessor extends BaseProcessor {
  static readonly SUBSYSTEM = 'cpucore';
  private static coreLabel(index: number): string {
    return `CPU${String(index + 1).padStart(2, '0')}`;
  }

  override generateArchitecture(data: FortigateFetchedData): ArchitectureNode[] {
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    return this.cores(data).map((core, index) =>
      ObjectHierarchyHelper.createNode(
        ObjectHierarchyHelper.cpuCoreItemId(this.hostcfgId, index),
        CpuCoreProcessor.coreLabel(index),
        CpuCoreProcessor.SUBSYSTEM,
        String(index),
        [deviceId],
      ),
    );
  }

  override generateConfiguration(data: FortigateFetchedData): ConfigurationLayer {
    const out: ConfigurationLayer = {};
    this.cores(data).forEach((_, index) => {
      const id = ObjectHierarchyHelper.cpuCoreItemId(this.hostcfgId, index);
      out[id] = {
        core_index: String(index + 1),
        core_label: CpuCoreProcessor.coreLabel(index),
      };
    });
    return out;
  }

  override generateHealthStatus(data: FortigateFetchedData): ProcessorHealthOutput {
    const out: ProcessorHealthOutput = { statuses: [], data: {} };
    this.cores(data).forEach((_, index) => {
      const id = ObjectHierarchyHelper.cpuCoreItemId(this.hostcfgId, index);
      const label = CpuCoreProcessor.coreLabel(index);
      out.statuses.push({ item_id: id, label, status: 'ok', data: '' });
      out.data[id] = this.hsEntry(label, 'ok', '');
    });
    return out;
  }

  override generatePerformance(data: FortigateFetchedData, timestamp: number): PerformanceLayer {
    const perf: PerformanceLayer = {};
    this.cores(data).forEach((core, index) => {
      const id = ObjectHierarchyHelper.cpuCoreItemId(this.hostcfgId, index);
      const cpuUsage = this.calcUsage(core.user, core.system, core.iowait, core.idle);
      this.addPerf(perf, CpuCoreProcessor.SUBSYSTEM, id, timestamp, {
        cpu_usage: cpuUsage,
        cpu_user: core.user ?? null,
        cpu_system: core.system ?? null,
        // Idle as remainder so the stacked per-core CPU chart totals 100%
        // (nice/irq modes that aren't plotted get folded into Idle).
        cpu_idle: this.idleFill(core),
        cpu_wait: core.iowait ?? null,
      });
    });
    return perf;
  }

  private cores(data: FortigateFetchedData): FortigatePerformanceCpuCore[] {
    const cores = data.performanceStatus?.cpu?.cores;
    return Array.isArray(cores) ? cores : [];
  }

  private calcUsage(user?: number, system?: number, iowait?: number, idle?: number): number | null {
    // Busy = user + system + iowait, the exact complement of the Idle slice
    // (idle = 100 - busy). Same definition as the device-level cpu_usage.
    if ([user, system, iowait].some(v => typeof v === 'number')) {
      return Math.max(0, Math.min(100, (user ?? 0) + (system ?? 0) + (iowait ?? 0)));
    }
    if (typeof idle === 'number') {
      return Math.max(0, Math.min(100, 100 - idle));
    }
    return null;
  }

  /** Idle slice as remainder so IO Wait + System + User + Idle === 100%. */
  private idleFill(core: FortigatePerformanceCpuCore): number | null {
    if (core.user == null && core.system == null && core.iowait == null && core.idle == null) return null;
    const busy = (core.user ?? 0) + (core.system ?? 0) + (core.iowait ?? 0);
    return Math.max(0, Math.min(100, 100 - busy));
  }
}
