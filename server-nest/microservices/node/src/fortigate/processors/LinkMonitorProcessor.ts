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
 * Link Monitor processor (`system/link-monitor`). Independent of SD-WAN -- a
 * link-monitor entry can probe any reachable target, while SD-WAN
 * health-check entries follow virtual-wan SLAs. Same vendor metric vocabulary
 * as SD-WAN members so the conversion rules match.
 */
export class LinkMonitorProcessor extends BaseProcessor {
  static readonly SUBSYSTEM = 'linkmonitor';

  override generateArchitecture(data: FortigateFetchedData): ArchitectureNode[] {
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    return (data.linkMonitor || []).map(lm => {
      const member = lm.member || 'link';
      const monitor = lm.monitor || 'monitor';
      const id = ObjectHierarchyHelper.linkMonitorItemId(this.hostcfgId, lm.vdom, monitor, member);
      const label = `${member}@${monitor}`;
      return ObjectHierarchyHelper.createNode(id, label, LinkMonitorProcessor.SUBSYSTEM, label, [deviceId]);
    });
  }

  override generateConfiguration(data: FortigateFetchedData): ConfigurationLayer {
    const out: ConfigurationLayer = {};
    for (const lm of data.linkMonitor || []) {
      const member = lm.member || 'link';
      const monitor = lm.monitor || 'monitor';
      const id = ObjectHierarchyHelper.linkMonitorItemId(this.hostcfgId, lm.vdom, monitor, member);
      out[id] = {
        vdom: this.str(lm.vdom),
        monitor: this.str(lm.monitor),
        link: this.str(lm.member),
        probe_status: this.str(lm.status),
      };
    }
    return out;
  }

  override generateHealthStatus(data: FortigateFetchedData): ProcessorHealthOutput {
    const out: ProcessorHealthOutput = { statuses: [], data: {} };
    for (const lm of data.linkMonitor || []) {
      const member = lm.member || 'link';
      const monitor = lm.monitor || 'monitor';
      const id = ObjectHierarchyHelper.linkMonitorItemId(this.hostcfgId, lm.vdom, monitor, member);
      const label = `${member}@${monitor}`;
      const subStates: HealthSubState[] = [];
      const monitorState = StatusMapper.mapLinkMonitor(lm.status);
      subStates.push({
        category: 'linkmonitor',
        key: 'probe_status',
        label: 'Probe Status',
        status: monitorState.status,
        reason: monitorState.reason,
      });
      const latencyState = StatusMapper.mapThreshold(
        lm.latency != null ? lm.latency : null,
        120,
        250,
        'Latency',
        'ms',
      );
      subStates.push({
        category: 'linkmonitor',
        key: 'latency',
        label: 'Latency',
        status: latencyState.status,
        reason: latencyState.reason,
        value: lm.latency ?? undefined,
      });
      const lossState = StatusMapper.mapThreshold(
        lm.packet_loss != null ? lm.packet_loss : null,
        2,
        5,
        'Packet loss',
        '%',
      );
      subStates.push({
        category: 'linkmonitor',
        key: 'packet_loss',
        label: 'Packet Loss',
        status: lossState.status,
        reason: lossState.reason,
        value: lm.packet_loss ?? undefined,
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
    for (const lm of data.linkMonitor || []) {
      const member = lm.member || 'link';
      const monitor = lm.monitor || 'monitor';
      const id = ObjectHierarchyHelper.linkMonitorItemId(this.hostcfgId, lm.vdom, monitor, member);
      this.addPerf(perf, LinkMonitorProcessor.SUBSYSTEM, id, timestamp, {
        resp_t:          lm.latency != null ? lm.latency / 1000 : null,
        latency_jitter:  lm.jitter != null ? lm.jitter / 1000 : null,
        packet_loss:     lm.packet_loss != null ? lm.packet_loss / 100 : null,
        data_out:        lm.tx_bandwidth != null ? lm.tx_bandwidth / 8 : null,
        data_in:         lm.rx_bandwidth != null ? lm.rx_bandwidth / 8 : null,
        sessions_total:  lm.session ?? null,
      });
    }
    return perf;
  }
}
