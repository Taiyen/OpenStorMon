import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import { StatusMapper } from '../helpers/StatusMapper';
import {
  BaseProcessor,
  type ArchitectureNode,
  type ConfigurationLayer,
  type ProcessorHealthOutput,
} from './BaseProcessor';
import type { FortigateFetchedData } from '../Types';

/** OSPF neighbor processor. State enum: `Full` (8) -> ok, `Down` -> error, others -> warning. */
export class OspfNeighborProcessor extends BaseProcessor {
  static readonly SUBSYSTEM = 'ospfneighbor';

  override generateArchitecture(data: FortigateFetchedData): ArchitectureNode[] {
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    return (data.ospfNeighbors || []).map(n => {
      const id = ObjectHierarchyHelper.ospfNeighborItemId(this.hostcfgId, n.vdom, n.neighbor_ip || 'unknown', n.router_id);
      const label = n.router_id || n.neighbor_ip || id;
      return ObjectHierarchyHelper.createNode(id, label, OspfNeighborProcessor.SUBSYSTEM, label, [deviceId]);
    });
  }

  override generateConfiguration(data: FortigateFetchedData): ConfigurationLayer {
    const out: ConfigurationLayer = {};
    for (const n of data.ospfNeighbors || []) {
      const id = ObjectHierarchyHelper.ospfNeighborItemId(this.hostcfgId, n.vdom, n.neighbor_ip || 'unknown', n.router_id);
      out[id] = {
        vdom: this.str(n.vdom),
        neighbor_ip: this.str(n.neighbor_ip),
        router_id: this.str(n.router_id),
        priority: n.priority != null ? String(n.priority) : '',
        state: this.str(n.state),
      };
    }
    return out;
  }

  override generateHealthStatus(data: FortigateFetchedData): ProcessorHealthOutput {
    const out: ProcessorHealthOutput = { statuses: [], data: {} };
    for (const n of data.ospfNeighbors || []) {
      const id = ObjectHierarchyHelper.ospfNeighborItemId(this.hostcfgId, n.vdom, n.neighbor_ip || 'unknown', n.router_id);
      const label = n.router_id || n.neighbor_ip || id;
      const result = StatusMapper.mapOspfNeighbor(n.state);
      out.statuses.push({ item_id: id, label, status: result.status, data: result.reason });
      out.data[id] = this.hsEntry(label, result.status, result.reason);
    }
    return out;
  }
}
