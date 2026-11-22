import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import {
  BaseProcessor,
  type ArchitectureNode,
  type ConfigurationLayer,
  type HealthSubState,
  type PerformanceLayer,
  type ProcessorHealthOutput,
} from './BaseProcessor';
import type { F5FetchedData } from '../Types';

/**
 * VLAN processor, fed by `GET /mgmt/tm/net/vlan[/stats]` +
 * per-VLAN `.../interfaces` sub-collection via F5Collector. Self-IPs
 * (`/mgmt/tm/net/self`) have no independent traffic counters and no VLAN
 * "down" state to report, so they're folded into this subsystem's
 * `self_ips` config field rather than given their own subsystem/health
 * status - see F5Vlan doc comment in Types.ts.
 */
export class VlanProcessor extends BaseProcessor {
  static readonly SUBSYSTEM = 'vlan';

  override generateArchitecture(data: F5FetchedData): ArchitectureNode[] {
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    return data.vlans.map(vlan =>
      ObjectHierarchyHelper.createNode(
        ObjectHierarchyHelper.vlanItemId(this.hostcfgId, vlan.fullPath),
        ObjectHierarchyHelper.displayName(vlan.fullPath),
        VlanProcessor.SUBSYSTEM,
        vlan.fullPath,
        [deviceId],
      ),
    );
  }

  override generateConfiguration(data: F5FetchedData): ConfigurationLayer {
    const out: ConfigurationLayer = {};
    for (const vlan of data.vlans) {
      const id = ObjectHierarchyHelper.vlanItemId(this.hostcfgId, vlan.fullPath);
      out[id] = {
        full_path: vlan.fullPath,
        vlan_id: this.str(vlan.tag),
        mtu: this.str(vlan.mtu),
        interfaces: (vlan.taggedInterfaces ?? []).join(', '),
        self_ips: (vlan.selfIps ?? []).join(', '),
      };
    }
    return out;
  }

  override generateHealthStatus(data: F5FetchedData): ProcessorHealthOutput {
    const out: ProcessorHealthOutput = { statuses: [], data: {} };
    for (const vlan of data.vlans) {
      const id = ObjectHierarchyHelper.vlanItemId(this.hostcfgId, vlan.fullPath);
      // No down-state signal is available for a VLAN itself on this
      // endpoint (no link/operational status field) - only flag it if it
      // has no tagged interfaces carrying it at all.
      const hasInterfaces = (vlan.taggedInterfaces ?? []).length > 0;
      const status = hasInterfaces ? 'ok' : 'warning';
      const reason = hasInterfaces ? '' : 'No tagged interfaces';
      const subStates: HealthSubState[] = [
        { category: 'interfaces', key: 'tagged_interfaces', label: 'Tagged Interfaces', status, reason, value: vlan.taggedInterfaces?.length ?? 0 },
      ];
      out.statuses.push({ item_id: id, label: ObjectHierarchyHelper.displayName(vlan.fullPath), status, data: reason });
      out.data[id] = this.hsEntryWithItems(ObjectHierarchyHelper.displayName(vlan.fullPath), subStates);
    }
    return out;
  }

  override generatePerformance(data: F5FetchedData, timestamp: number): PerformanceLayer {
    const perf: PerformanceLayer = {};
    for (const vlan of data.vlans) {
      const id = ObjectHierarchyHelper.vlanItemId(this.hostcfgId, vlan.fullPath);
      const bitsInRate = this.ratePerSec(id, 'bits_in', vlan.bitsIn);
      const bitsOutRate = this.ratePerSec(id, 'bits_out', vlan.bitsOut);
      this.addPerf(perf, VlanProcessor.SUBSYSTEM, id, timestamp, {
        bits_data_in: bitsInRate,
        bits_data_out: bitsOutRate,
        data_in: bitsInRate != null ? bitsInRate / 8 : null,
        data_out: bitsOutRate != null ? bitsOutRate / 8 : null,
      });
    }
    return perf;
  }
}
