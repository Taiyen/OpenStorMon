import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import { StatusMapper } from '../helpers/StatusMapper';
import {
  BaseProcessor,
  type ArchitectureNode,
  type ConfigurationLayer,
  type PerformanceLayer,
  type ProcessorHealthOutput,
} from './BaseProcessor';
import type { F5FetchedData, F5PoolMember } from '../Types';

/**
 * LTM pool member processor - a node participating in a specific pool, on a
 * specific port, fed by one `/mgmt/tm/ltm/pool/<pool>/members/stats` call
 * per pool (F5Collector). The device stays the first parent (the generic LAN
 * menu lists a device's direct children), the pool and the node are added as
 * further parents - same multi-parent pattern as Palo Alto.
 */
export class PoolMemberProcessor extends BaseProcessor {
  static readonly SUBSYSTEM = 'poolmember';

  /** "pool_web/10.0.1.10:80", pools outside /Common with their full path. */
  static label(member: F5PoolMember): string {
    return `${ObjectHierarchyHelper.displayName(member.poolFullPath)}/${member.name}`;
  }

  /** Parents: the device + its pool + the node it runs on. */
  override generateArchitecture(data: F5FetchedData): ArchitectureNode[] {
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    const poolPaths = new Set(data.pools.map(pool => pool.fullPath));
    const nodePaths = new Set(data.nodes.map(node => node.fullPath));
    return data.poolMembers.map(member => {
      const parents = [deviceId];
      if (poolPaths.has(member.poolFullPath)) {
        parents.push(ObjectHierarchyHelper.poolItemId(this.hostcfgId, member.poolFullPath));
      }
      const nodePath = member.nodeName ? ObjectHierarchyHelper.toFullPath(member.nodeName) : undefined;
      if (nodePath && nodePaths.has(nodePath)) {
        parents.push(ObjectHierarchyHelper.nodeItemId(this.hostcfgId, nodePath));
      }
      return ObjectHierarchyHelper.createNode(
        ObjectHierarchyHelper.poolMemberItemId(this.hostcfgId, member.poolFullPath, member.fullPath),
        PoolMemberProcessor.label(member),
        PoolMemberProcessor.SUBSYSTEM,
        member.fullPath,
        parents,
      );
    });
  }

  override generateConfiguration(data: F5FetchedData): ConfigurationLayer {
    const out: ConfigurationLayer = {};
    for (const member of data.poolMembers) {
      const id = ObjectHierarchyHelper.poolMemberItemId(this.hostcfgId, member.poolFullPath, member.fullPath);
      out[id] = {
        full_path: member.fullPath,
        pool_name: member.poolFullPath,
        node_name: this.str(member.nodeName),
        address: this.str(member.address),
        port: this.str(member.port),
        connection_limit: this.str(member.connectionLimit),
        dynamic_ratio: this.str(member.dynamicRatio),
        ephemeral: this.str(member.ephemeral),
        logging: this.str(member.logging),
        monitor: this.str(member.monitor),
        priority_group: this.str(member.priorityGroup),
        ratio: this.str(member.ratio),
        session: this.str(member.session),
        state: this.str(member.state),
      };
    }
    return out;
  }

  override generateHealthStatus(data: F5FetchedData): ProcessorHealthOutput {
    const out: ProcessorHealthOutput = { statuses: [], data: {} };
    for (const member of data.poolMembers) {
      const id = ObjectHierarchyHelper.poolMemberItemId(this.hostcfgId, member.poolFullPath, member.fullPath);
      const label = PoolMemberProcessor.label(member);
      const { status, reason } = StatusMapper.mapNodeStatus(
        member.monitorStatus,
        member.availabilityState,
        member.enabledState,
        member.statusReason,
      );
      out.statuses.push({ item_id: id, label, status, data: reason });
      // Category = device Health Status page tab (F5loadbalancerHealthstatusPage).
      out.data[id] = this.hsEntryWithItems(label, [
        { category: 'poolmember', key: 'monitor', label: 'Monitor', status, reason },
      ], reason);
    }
    return out;
  }

  override generatePerformance(data: F5FetchedData, timestamp: number): PerformanceLayer {
    const perf: PerformanceLayer = {};
    for (const member of data.poolMembers) {
      const id = ObjectHierarchyHelper.poolMemberItemId(this.hostcfgId, member.poolFullPath, member.fullPath);
      this.addPerf(perf, PoolMemberProcessor.SUBSYSTEM, id, timestamp, {
        active_connections: member.curConns,
        max_connections: member.maxConns,
        bits_data_in: this.ratePerSec(id, 'bits_in', member.bitsIn),
        bits_data_out: this.ratePerSec(id, 'bits_out', member.bitsOut),
        connection_rate: this.ratePerSec(id, 'tot_conns', member.totConns),
      });
    }
    return perf;
  }
}
