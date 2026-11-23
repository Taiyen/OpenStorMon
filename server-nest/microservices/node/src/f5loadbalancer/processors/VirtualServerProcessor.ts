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
import { F5_CONN_DURATION_TO_MS } from '../F5Constants';

/**
 * LTM virtual server (VIP) processor, fed by `GET /mgmt/tm/ltm/virtual` +
 * `/mgmt/tm/ltm/virtual/stats` via F5Collector.
 */
export class VirtualServerProcessor extends BaseProcessor {
  static readonly SUBSYSTEM = 'virtualserver';

  /** Parents: the device + the virtual address the VS listens on (matched by path, then by address). */
  override generateArchitecture(data: F5FetchedData): ArchitectureNode[] {
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    const vaByPath = new Map(data.virtualAddresses.map(va => [va.fullPath, va]));
    const vaByAddress = new Map(data.virtualAddresses.filter(va => va.address).map(va => [va.address, va]));
    return data.virtualServers.map(vs => {
      const parents = [deviceId];
      if (vs.destination) {
        const target = ObjectHierarchyHelper.destinationWithoutPort(ObjectHierarchyHelper.toFullPath(vs.destination));
        const va = vaByPath.get(target) ?? vaByAddress.get(target.slice(target.lastIndexOf('/') + 1));
        if (va) parents.push(ObjectHierarchyHelper.virtualAddressItemId(this.hostcfgId, va.fullPath));
      }
      return ObjectHierarchyHelper.createNode(
        ObjectHierarchyHelper.virtualServerItemId(this.hostcfgId, vs.fullPath),
        ObjectHierarchyHelper.displayName(vs.fullPath),
        VirtualServerProcessor.SUBSYSTEM,
        vs.fullPath,
        parents,
      );
    });
  }

  override generateConfiguration(data: F5FetchedData): ConfigurationLayer {
    const out: ConfigurationLayer = {};
    for (const vs of data.virtualServers) {
      const id = ObjectHierarchyHelper.virtualServerItemId(this.hostcfgId, vs.fullPath);
      out[id] = {
        full_path: vs.fullPath,
        destination: this.str(vs.destination),
        pool: this.str(vs.pool),
        ip_protocol: this.str(vs.ipProtocol),
        enabled: this.boolStr(vs.enabled),
        mask: this.str(vs.mask),
        source: this.str(vs.source),
        source_address_translation: this.str(vs.sourceAddressTranslationType),
        translate_address: this.str(vs.translateAddress),
        translate_port: this.str(vs.translatePort),
        connection_limit: this.str(vs.connectionLimit),
        vs_index: this.str(vs.vsIndex),
        sync_cookie_status: this.str(vs.syncookieStatus),
        vlans_mode: vs.vlansEnabled ? 'Allowed on' : vs.vlansDisabled ? 'Denied on' : '',
        vlans: (vs.vlans ?? []).join(', '),
      };
    }
    return out;
  }

  override generateHealthStatus(data: F5FetchedData): ProcessorHealthOutput {
    const out: ProcessorHealthOutput = { statuses: [], data: {} };
    for (const vs of data.virtualServers) {
      const id = ObjectHierarchyHelper.virtualServerItemId(this.hostcfgId, vs.fullPath);
      const { status, reason } = StatusMapper.mapNodeStatus(
        undefined,
        vs.availabilityState,
        vs.enabledState,
        vs.statusReason,
      );
      out.statuses.push({ item_id: id, label: ObjectHierarchyHelper.displayName(vs.fullPath), status, data: reason });
      // Category = device Health Status page tab (F5loadbalancerHealthstatusPage).
      out.data[id] = this.hsEntryWithItems(ObjectHierarchyHelper.displayName(vs.fullPath), [
        { category: 'virtualserver', key: 'availability', label: 'Availability', status, reason },
      ], reason);
    }
    return out;
  }

  override generatePerformance(data: F5FetchedData, timestamp: number): PerformanceLayer {
    const perf: PerformanceLayer = {};
    for (const vs of data.virtualServers) {
      const id = ObjectHierarchyHelper.virtualServerItemId(this.hostcfgId, vs.fullPath);
      this.addPerf(perf, VirtualServerProcessor.SUBSYSTEM, id, timestamp, {
        active_connections: vs.curConns,
        max_connections: vs.maxConns,
        bits_data_in: this.ratePerSec(id, 'bits_in', vs.bitsIn),
        bits_data_out: this.ratePerSec(id, 'bits_out', vs.bitsOut),
        connection_rate: this.ratePerSec(id, 'tot_conns', vs.totConns),
        pkts_in: this.ratePerSec(id, 'pkts_in', vs.pktsIn),
        pkts_out: this.ratePerSec(id, 'pkts_out', vs.pktsOut),
        conn_duration_min: this.durationMs(vs.connDurationMin),
        conn_duration_max: this.durationMs(vs.connDurationMax),
        conn_duration_mean: this.durationMs(vs.connDurationMean),
      });
    }
    return perf;
  }

  private durationMs(value: number | undefined): number | undefined {
    return value == null ? undefined : value * F5_CONN_DURATION_TO_MS;
  }
}
