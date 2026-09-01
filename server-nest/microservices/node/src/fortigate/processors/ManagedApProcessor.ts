import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import { StatusMapper } from '../helpers/StatusMapper';
import {
  BaseProcessor,
  type ArchitectureNode,
  type ConfigurationLayer,
  type HealthSubState,
  type PerformanceLayer,
  type ProcessorHealthOutput,
} from './BaseProcessor';
import type { FortigateFetchedData } from '../Types';

/**
 * FortiAP (managed-ap) processor. Radios are folded into configuration
 * (channels CSV) instead of becoming separate ObjectItems -- per-AP overview
 * is the typical UX granularity; per-radio history can be added later if
 * required.
 */
export class ManagedApProcessor extends BaseProcessor {
  static readonly SUBSYSTEM = 'managedap';

  override generateArchitecture(data: FortigateFetchedData): ArchitectureNode[] {
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    return (data.managedAps || []).map(ap => {
      const id = ObjectHierarchyHelper.managedApItemId(this.hostcfgId, ap.wtp_id || ap.serial || 'unknown');
      const label = ap.name || ap.wtp_id || id;
      return ObjectHierarchyHelper.createNode(id, label, ManagedApProcessor.SUBSYSTEM, ap.wtp_id || id, [deviceId]);
    });
  }

  override generateConfiguration(data: FortigateFetchedData): ConfigurationLayer {
    const out: ConfigurationLayer = {};
    for (const ap of data.managedAps || []) {
      const id = ObjectHierarchyHelper.managedApItemId(this.hostcfgId, ap.wtp_id || ap.serial || 'unknown');
      const channelsArr = ap.radios?.map(r => String(r.radio_id ?? '')).filter(s => s) || [];
      out[id] = {
        vdom: this.str(ap.vdom),
        ap_name: this.str(ap.name),
        wtp_id: this.str(ap.wtp_id),
        model: this.str(ap.model),
        serial: this.str(ap.serial),
        os_version: this.str(ap.os_version),
        radio_count: ap.radio_count != null ? String(ap.radio_count) : String(ap.radios?.length ?? 0),
        channels: channelsArr.join(','),
        // Topology field: which FortiGate interface this AP uplinks through.
        fortigate_uplink_iface: this.str(ap.connecting_intf),
        connecting_from: this.str(ap.connecting_from),
      };
    }
    return out;
  }

  override generateHealthStatus(data: FortigateFetchedData): ProcessorHealthOutput {
    const out: ProcessorHealthOutput = { statuses: [], data: {} };
    for (const ap of data.managedAps || []) {
      const id = ObjectHierarchyHelper.managedApItemId(this.hostcfgId, ap.wtp_id || ap.serial || 'unknown');
      const label = ap.name || ap.wtp_id || id;
      const result = StatusMapper.mapManagedAp(ap.status);
      const subStates: HealthSubState[] = [{
        category: 'fortiap',
        key: 'ap_status',
        label: 'AP Status',
        status: result.status,
        reason: result.reason,
      }];
      out.statuses.push({ item_id: id, label, status: result.status, data: result.reason });
      out.data[id] = this.hsEntryWithItems(label, subStates, result.reason);
    }
    return out;
  }

  override generatePerformance(data: FortigateFetchedData, timestamp: number): PerformanceLayer {
    const perf: PerformanceLayer = {};
    for (const ap of data.managedAps || []) {
      const id = ObjectHierarchyHelper.managedApItemId(this.hostcfgId, ap.wtp_id || ap.serial || 'unknown');
      // Roll up radios into AP-level metrics. NG aggregates on read; we keep
      // per-AP rows to match the simulator profiles.
      const sumBwRx = (ap.radios || []).reduce<number>((acc, r) => acc + (r.bw_rx || 0), 0);
      const sumBwTx = (ap.radios || []).reduce<number>((acc, r) => acc + (r.bw_tx || 0), 0);
      const sumRetries = (ap.radios || []).reduce<number>((acc, r) => acc + (r.tx_retries || 0), 0);
      const sumDiscards = (ap.radios || []).reduce<number>((acc, r) => acc + (r.tx_discards || 0), 0);
      const memUsedPercent = this.apMemoryUsedPercent(ap.mem_used, ap.mem_free, ap.mem_total);
      this.addPerf(perf, ManagedApProcessor.SUBSYSTEM, id, timestamp, {
        cpu_usage:           StatusMapper.sanitizePercent(ap.cpu_usage ?? null),
        memory_free:         ap.mem_free ?? null,
        memory_used_percent: memUsedPercent,
        radio_data_in:       ap.radios?.length ? sumBwRx : null,
        radio_data_out:      ap.radios?.length ? sumBwTx : null,
        radio_retries_out:   ap.radios?.length ? sumRetries : null,
        radio_discards_out:  ap.radios?.length ? sumDiscards : null,
      });
    }
    return perf;
  }

  private apMemoryUsedPercent(memUsed?: number, memFree?: number, memTotal?: number): number | null {
    if (typeof memTotal === 'number' && memTotal > 0) {
      if (typeof memUsed === 'number' && memUsed >= 0) {
        return StatusMapper.sanitizePercent((memUsed / memTotal) * 100);
      }
      if (typeof memFree === 'number' && memFree >= 0) {
        return StatusMapper.sanitizePercent((1 - (memFree / memTotal)) * 100);
      }
      return null;
    }
    if (typeof memUsed === 'number' && typeof memFree === 'number') {
      const total = memUsed + memFree;
      if (total > 0) {
        return StatusMapper.sanitizePercent((memUsed / total) * 100);
      }
    }
    return null;
  }
}
