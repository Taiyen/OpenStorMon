import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import { StatusMapper } from '../helpers/StatusMapper';
import {
  BaseProcessor,
  type ArchitectureNode,
  type ConfigurationLayer,
  type PerformanceLayer,
  type ProcessorHealthOutput,
} from './BaseProcessor';
import type { F5FetchedData } from '../Types';

/** LTM node processor, fed by `GET /mgmt/tm/ltm/node/stats` via F5Collector. */
export class NodeProcessor extends BaseProcessor {
  static readonly SUBSYSTEM = 'node';

  override generateArchitecture(data: F5FetchedData): ArchitectureNode[] {
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    return data.nodes.map(node =>
      ObjectHierarchyHelper.createNode(
        ObjectHierarchyHelper.nodeItemId(this.hostcfgId, node.fullPath),
        ObjectHierarchyHelper.displayName(node.fullPath),
        NodeProcessor.SUBSYSTEM,
        node.fullPath,
        [deviceId],
      ),
    );
  }

  override generateConfiguration(data: F5FetchedData): ConfigurationLayer {
    const out: ConfigurationLayer = {};
    for (const node of data.nodes) {
      const id = ObjectHierarchyHelper.nodeItemId(this.hostcfgId, node.fullPath);
      out[id] = {
        full_path: node.fullPath,
        address: this.str(node.address),
        monitor_status: this.str(node.monitorStatus),
        enabled_state: this.str(node.enabledState),
        connection_limit: this.str(node.connectionLimit),
        dynamic_ratio: this.str(node.dynamicRatio),
        monitor: this.str(node.monitor),
        ratio: this.str(node.ratio),
      };
    }
    return out;
  }

  override generateHealthStatus(data: F5FetchedData): ProcessorHealthOutput {
    const out: ProcessorHealthOutput = { statuses: [], data: {} };
    for (const node of data.nodes) {
      const id = ObjectHierarchyHelper.nodeItemId(this.hostcfgId, node.fullPath);
      const { status, reason } = StatusMapper.mapNodeStatus(
        node.monitorStatus,
        node.availabilityState,
        node.enabledState,
        node.statusReason,
      );
      out.statuses.push({ item_id: id, label: ObjectHierarchyHelper.displayName(node.fullPath), status, data: reason });
      // Category = device Health Status page tab (F5loadbalancerHealthstatusPage).
      out.data[id] = this.hsEntryWithItems(ObjectHierarchyHelper.displayName(node.fullPath), [
        { category: 'node', key: 'monitor', label: 'Monitor', status, reason },
      ], reason);
    }
    return out;
  }

  override generatePerformance(data: F5FetchedData, timestamp: number): PerformanceLayer {
    const perf: PerformanceLayer = {};
    for (const node of data.nodes) {
      const id = ObjectHierarchyHelper.nodeItemId(this.hostcfgId, node.fullPath);
      this.addPerf(perf, NodeProcessor.SUBSYSTEM, id, timestamp, {
        active_connections: node.curConns,
        max_connections: node.maxConns,
        bits_data_in: this.ratePerSec(id, 'bits_in', node.bitsIn),
        bits_data_out: this.ratePerSec(id, 'bits_out', node.bitsOut),
        connection_rate: this.ratePerSec(id, 'tot_conns', node.totConns),
        pkts_in: this.ratePerSec(id, 'pkts_in', node.pktsIn),
        pkts_out: this.ratePerSec(id, 'pkts_out', node.pktsOut),
      });
    }
    return perf;
  }
}
