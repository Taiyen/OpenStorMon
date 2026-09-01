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
 * SD-WAN member processor. One ObjectItem per (vdom, sla, member) tuple
 * surfaced by `virtual-wan/health-check`.
 *
 * Note: `data.sdwan` rows are already flattened from the double-nested
 * FortiOS map by FortigateCollector (see Types.FortigateHealthCheckMember).
 */
export class SdwanMemberProcessor extends BaseProcessor {
  static readonly SUBSYSTEM = 'sdwanmember';

  override generateArchitecture(data: FortigateFetchedData): ArchitectureNode[] {
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    return (data.sdwan || []).map(hc => {
      const sla = hc.monitor || 'sla';
      const member = hc.member || 'iface';
      const id = ObjectHierarchyHelper.sdwanMemberItemId(this.hostcfgId, hc.vdom, sla, member);
      const label = `${member}@${sla}`;
      return ObjectHierarchyHelper.createNode(id, label, SdwanMemberProcessor.SUBSYSTEM, label, [deviceId]);
    });
  }

  override generateConfiguration(data: FortigateFetchedData): ConfigurationLayer {
    const out: ConfigurationLayer = {};
    for (const hc of data.sdwan || []) {
      const sla = hc.monitor || 'sla';
      const member = hc.member || 'iface';
      const id = ObjectHierarchyHelper.sdwanMemberItemId(this.hostcfgId, hc.vdom, sla, member);
      out[id] = {
        vdom: this.str(hc.vdom),
        sla: this.str(hc.monitor),
        interface: this.str(hc.member),
        member_status: this.str(hc.status),
      };
    }
    return out;
  }

  override generateHealthStatus(data: FortigateFetchedData): ProcessorHealthOutput {
    const out: ProcessorHealthOutput = { statuses: [], data: {} };
    for (const hc of data.sdwan || []) {
      const sla = hc.monitor || 'sla';
      const member = hc.member || 'iface';
      const id = ObjectHierarchyHelper.sdwanMemberItemId(this.hostcfgId, hc.vdom, sla, member);
      const label = `${member}@${sla}`;
      const subStates: HealthSubState[] = [];
      const memberState = StatusMapper.mapSdwanMember(hc.status);
      subStates.push({
        category: 'sdwan',
        key: 'member_status',
        label: 'Member Status',
        status: memberState.status,
        reason: memberState.reason,
      });
      const slaState = StatusMapper.mapSdwanSlaTargets(hc.sla_targets_met);
      subStates.push({
        category: 'sdwan',
        key: 'sla_targets',
        label: 'SLA Targets',
        status: slaState.status,
        reason: slaState.reason,
      });
      let status: ProcessorHealthOutput['statuses'][number]['status'] = 'ok';
      const reasons: string[] = [];
      for (const item of subStates) {
        status = StatusMapper.escalate(status, item.status);
        if (item.status !== 'ok' && item.reason) reasons.push(item.reason);
      }
      out.statuses.push({ item_id: id, label, status, data: reasons.join(', ') });
      out.data[id] = this.hsEntryWithItems(label, subStates);
    }
    return out;
  }

  override generatePerformance(data: FortigateFetchedData, timestamp: number): PerformanceLayer {
    const perf: PerformanceLayer = {};
    for (const hc of data.sdwan || []) {
      const sla = hc.monitor || 'sla';
      const member = hc.member || 'iface';
      const id = ObjectHierarchyHelper.sdwanMemberItemId(this.hostcfgId, hc.vdom, sla, member);
      // FortiOS units: latency/jitter ms -> seconds, packet_loss % -> ratio,
      // tx_bandwidth/rx_bandwidth bps -> B/s.
      this.addPerf(perf, SdwanMemberProcessor.SUBSYSTEM, id, timestamp, {
        resp_t:          hc.latency != null ? hc.latency / 1000 : null,
        latency_jitter:  hc.jitter != null ? hc.jitter / 1000 : null,
        packet_loss:     hc.packet_loss != null ? hc.packet_loss / 100 : null,
        data_out:        hc.tx_bandwidth != null ? hc.tx_bandwidth / 8 : null,
        data_in:         hc.rx_bandwidth != null ? hc.rx_bandwidth / 8 : null,
        sessions_total:  hc.session ?? null,
      });
    }
    return perf;
  }
}
