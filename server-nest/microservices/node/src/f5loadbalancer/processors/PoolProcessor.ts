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

/** LTM pool processor, fed by `GET /mgmt/tm/ltm/pool` + `/mgmt/tm/ltm/pool/stats` via F5Collector. */
export class PoolProcessor extends BaseProcessor {
  static readonly SUBSYSTEM = 'pool';

  /** Parents: the device + every virtual server using the pool as its default pool. */
  override generateArchitecture(data: F5FetchedData): ArchitectureNode[] {
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    const virtualServersByPool = new Map<string, string[]>();
    for (const vs of data.virtualServers) {
      if (!vs.pool) continue;
      const poolPath = ObjectHierarchyHelper.toFullPath(vs.pool);
      virtualServersByPool.set(poolPath, [
        ...(virtualServersByPool.get(poolPath) || []),
        ObjectHierarchyHelper.virtualServerItemId(this.hostcfgId, vs.fullPath),
      ]);
    }
    return data.pools.map(pool =>
      ObjectHierarchyHelper.createNode(
        ObjectHierarchyHelper.poolItemId(this.hostcfgId, pool.fullPath),
        ObjectHierarchyHelper.displayName(pool.fullPath),
        PoolProcessor.SUBSYSTEM,
        pool.fullPath,
        [deviceId, ...(virtualServersByPool.get(pool.fullPath) || [])],
      ),
    );
  }

  override generateConfiguration(data: F5FetchedData): ConfigurationLayer {
    const out: ConfigurationLayer = {};
    for (const pool of data.pools) {
      const id = ObjectHierarchyHelper.poolItemId(this.hostcfgId, pool.fullPath);
      out[id] = {
        full_path: pool.fullPath,
        load_balancing_mode: this.str(pool.loadBalancingMode),
        monitor: this.str(pool.monitor),
        allow_nat: this.str(pool.allowNat),
        allow_snat: this.str(pool.allowSnat),
        min_active_members: this.str(pool.minActiveMembers),
        service_down_action: this.str(pool.serviceDownAction),
        slow_ramp_time: this.str(pool.slowRampTime),
      };
    }
    return out;
  }

  override generateHealthStatus(data: F5FetchedData): ProcessorHealthOutput {
    const out: ProcessorHealthOutput = { statuses: [], data: {} };
    for (const pool of data.pools) {
      const id = ObjectHierarchyHelper.poolItemId(this.hostcfgId, pool.fullPath);
      const { status, reason } = StatusMapper.mapPoolStatus(
        pool.availabilityState,
        pool.enabledState,
        pool.activeMemberCnt,
        pool.statusReason,
      );
      out.statuses.push({ item_id: id, label: ObjectHierarchyHelper.displayName(pool.fullPath), status, data: reason });
      // Category = device Health Status page tab (F5loadbalancerHealthstatusPage).
      out.data[id] = this.hsEntryWithItems(ObjectHierarchyHelper.displayName(pool.fullPath), [
        { category: 'pool', key: 'availability', label: 'Availability', status, reason },
      ], reason);
    }
    return out;
  }

  override generatePerformance(data: F5FetchedData, timestamp: number): PerformanceLayer {
    const perf: PerformanceLayer = {};
    for (const pool of data.pools) {
      const id = ObjectHierarchyHelper.poolItemId(this.hostcfgId, pool.fullPath);
      this.addPerf(perf, PoolProcessor.SUBSYSTEM, id, timestamp, {
        active_connections: pool.curConns,
        max_connections: pool.maxConns,
        active_members: pool.activeMemberCnt,
        available_members: pool.availableMemberCnt,
        total_members: pool.memberCnt,
        bits_data_in: this.ratePerSec(id, 'bits_in', pool.bitsIn),
        bits_data_out: this.ratePerSec(id, 'bits_out', pool.bitsOut),
        connection_rate: this.ratePerSec(id, 'tot_conns', pool.totConns),
        pkts_in: this.ratePerSec(id, 'pkts_in', pool.pktsIn),
        pkts_out: this.ratePerSec(id, 'pkts_out', pool.pktsOut),
      });
    }
    return perf;
  }
}
