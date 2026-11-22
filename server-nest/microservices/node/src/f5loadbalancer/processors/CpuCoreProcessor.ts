import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import {
  BaseProcessor,
  type ArchitectureNode,
  type ConfigurationLayer,
  type PerformanceLayer,
  type ProcessorHealthOutput,
} from './BaseProcessor';
import type { F5FetchedData } from '../Types';

/** Per-core CPU processor, fed by `GET /mgmt/tm/sys/cpu` via F5Collector. */
export class CpuCoreProcessor extends BaseProcessor {
  static readonly SUBSYSTEM = 'cpucore';

  private static coreLabel(index: number): string {
    return `CPU${String(index + 1).padStart(2, '0')}`;
  }

  override generateArchitecture(data: F5FetchedData): ArchitectureNode[] {
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    return data.cpuCores.map(core =>
      ObjectHierarchyHelper.createNode(
        ObjectHierarchyHelper.cpuCoreItemId(this.hostcfgId, core.index),
        CpuCoreProcessor.coreLabel(core.index),
        CpuCoreProcessor.SUBSYSTEM,
        String(core.index),
        [deviceId],
      ),
    );
  }

  override generateConfiguration(data: F5FetchedData): ConfigurationLayer {
    const out: ConfigurationLayer = {};
    for (const core of data.cpuCores) {
      const id = ObjectHierarchyHelper.cpuCoreItemId(this.hostcfgId, core.index);
      out[id] = {
        core_index: String(core.index + 1),
        core_label: CpuCoreProcessor.coreLabel(core.index),
      };
    }
    return out;
  }

  override generateHealthStatus(data: F5FetchedData): ProcessorHealthOutput {
    const out: ProcessorHealthOutput = { statuses: [], data: {} };
    for (const core of data.cpuCores) {
      const id = ObjectHierarchyHelper.cpuCoreItemId(this.hostcfgId, core.index);
      const label = CpuCoreProcessor.coreLabel(core.index);
      out.statuses.push({ item_id: id, label, status: 'ok', data: '' });
      out.data[id] = this.hsEntry(label, 'ok', '');
    }
    return out;
  }

  override generatePerformance(data: F5FetchedData, timestamp: number): PerformanceLayer {
    const perf: PerformanceLayer = {};
    for (const core of data.cpuCores) {
      const id = ObjectHierarchyHelper.cpuCoreItemId(this.hostcfgId, core.index);
      this.addPerf(perf, CpuCoreProcessor.SUBSYSTEM, id, timestamp, {
        cpu_usage: core.usage,
        cpu_user: core.user,
        cpu_system: core.system,
        cpu_idle: core.idle,
      });
    }
    return perf;
  }
}
