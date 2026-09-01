import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import { StatusMapper } from '../helpers/StatusMapper';
import {
  BaseProcessor,
  type ArchitectureNode,
  type ConfigurationLayer,
  type ProcessorHealthOutput,
} from './BaseProcessor';
import type { FortigateFetchedData } from '../Types';

/**
 * BGP neighbor processor. IPv4 and IPv6 share the `bgp-neighbor` subsystem;
 * the `protocol` property distinguishes them.
 */
export class BgpNeighborProcessor extends BaseProcessor {
  static readonly SUBSYSTEM = 'bgpneighbor';

  override generateArchitecture(data: FortigateFetchedData): ArchitectureNode[] {
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    return (data.bgpNeighbors || []).map(n => {
      const id = ObjectHierarchyHelper.bgpNeighborItemId(this.hostcfgId, n.vdom, n.neighbor_ip || 'unknown');
      const label = `${n.neighbor_ip || ''}${n.remote_as != null ? ` (AS${n.remote_as})` : ''}`;
      return ObjectHierarchyHelper.createNode(id, label, BgpNeighborProcessor.SUBSYSTEM, n.neighbor_ip || id, [deviceId]);
    });
  }

  override generateConfiguration(data: FortigateFetchedData): ConfigurationLayer {
    const out: ConfigurationLayer = {};
    for (const n of data.bgpNeighbors || []) {
      const id = ObjectHierarchyHelper.bgpNeighborItemId(this.hostcfgId, n.vdom, n.neighbor_ip || 'unknown');
      out[id] = {
        vdom: this.str(n.vdom),
        neighbor_ip: this.str(n.neighbor_ip),
        remote_as: n.remote_as != null ? String(n.remote_as) : '',
        local_ip: this.str(n.local_ip),
        admin_status: this.boolStr(n.admin_status),
        protocol: this.str(n.type) || 'ipv4',
        state: this.str(n.state),
        paths: n.paths != null ? String(n.paths) : '',
      };
    }
    return out;
  }

  override generateHealthStatus(data: FortigateFetchedData): ProcessorHealthOutput {
    const out: ProcessorHealthOutput = { statuses: [], data: {} };
    for (const n of data.bgpNeighbors || []) {
      const id = ObjectHierarchyHelper.bgpNeighborItemId(this.hostcfgId, n.vdom, n.neighbor_ip || 'unknown');
      const label = `${n.neighbor_ip || ''}${n.remote_as != null ? ` (AS${n.remote_as})` : ''}`;
      const result = StatusMapper.mapBgpNeighbor(n.state);
      out.statuses.push({ item_id: id, label, status: result.status, data: result.reason });
      out.data[id] = this.hsEntry(label, result.status, result.reason);
    }
    return out;
  }
}
