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
import type { F5FetchedData } from '../Types';
import { F5_PORT_ERROR_RATE_THRESHOLDS } from '../F5Constants';

/** Physical interface (port) processor, fed by `GET /mgmt/tm/net/interface[/stats]` via F5Collector. */
export class PhysicalProcessor extends BaseProcessor {
  static readonly SUBSYSTEM = 'physical';

  /** Parents: the device + the trunk (port channel) the port is a member of. */
  override generateArchitecture(data: F5FetchedData): ArchitectureNode[] {
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    const trunkNames = new Set(data.trunks.map(trunk => trunk.name));
    return data.interfaces.map(iface =>
      ObjectHierarchyHelper.createNode(
        ObjectHierarchyHelper.physicalItemId(this.hostcfgId, iface.name),
        iface.name,
        PhysicalProcessor.SUBSYSTEM,
        iface.name,
        iface.trunkName && trunkNames.has(iface.trunkName)
          ? [deviceId, ObjectHierarchyHelper.portchannelItemId(this.hostcfgId, iface.trunkName)]
          : [deviceId],
      ),
    );
  }

  override generateConfiguration(data: F5FetchedData): ConfigurationLayer {
    const out: ConfigurationLayer = {};
    for (const iface of data.interfaces) {
      const id = ObjectHierarchyHelper.physicalItemId(this.hostcfgId, iface.name);
      out[id] = {
        mac_address: this.str(iface.macAddress),
        mtu: this.str(iface.mtu),
        media: this.str(iface.mediaActive),
        speed: iface.speedMbps != null ? String(iface.speedMbps * 1_000_000) : '',
        duplex: this.str(iface.duplex),
        // up/down like the other LAN hw types (LAN Port Health Status legend).
        admin_status: iface.enabled == null ? '' : (iface.enabled ? 'up' : 'down'),
        operational_status: this.str(iface.operationalStatus),
        // Drives LAN fleet heatmap eligibility (isLanHeatmapEligiblePort in
        // menu/Heatmap.ts) - mirrors FortiGate's InterfaceProcessor
        // (linkUp ? 'used' : 'unused').
        working_state: (iface.operationalStatus ?? '').toLowerCase() === 'up' ? 'used' : 'unused',
        lldp: this.str(iface.lldpAdmin),
        stp: this.str(iface.stp),
        trunk_name: this.str(iface.trunkName),
      };
    }
    return out;
  }

  override generateHealthStatus(data: F5FetchedData): ProcessorHealthOutput {
    const out: ProcessorHealthOutput = { statuses: [], data: {} };
    for (const iface of data.interfaces) {
      const id = ObjectHierarchyHelper.physicalItemId(this.hostcfgId, iface.name);
      const subStates: HealthSubState[] = [];

      const linkState = StatusMapper.mapLinkStatus(iface.operationalStatus);
      subStates.push({ category: 'interfaces', key: 'link', label: 'Link', status: linkState.status, reason: linkState.reason });

      // Same idempotent ratePerSec() calls PhysicalProcessor.generatePerformance
      // makes for the same (id, metric) pairs - safe to compute here too, see
      // CounterStateManager: repeat calls within one fetch cycle return the
      // same rate.
      const errorsRate = this.ratePerSec(id, 'errors_all', iface.errorsAll);
      const pktsInRate = this.ratePerSec(id, 'pkts_in', iface.pktsIn);
      const pktsOutRate = this.ratePerSec(id, 'pkts_out', iface.pktsOut);
      const totalPktsRate = (pktsInRate ?? 0) + (pktsOutRate ?? 0);
      const errorRatePct = errorsRate != null && totalPktsRate > 0 ? (errorsRate / totalPktsRate) * 100 : null;
      const errorState = StatusMapper.mapThreshold(errorRatePct, F5_PORT_ERROR_RATE_THRESHOLDS.warning, F5_PORT_ERROR_RATE_THRESHOLDS.error, 'Error rate', '%');
      subStates.push({ category: 'interfaces', key: 'error_rate', label: 'Error Rate', status: errorState.status, reason: errorState.reason, value: errorRatePct ?? undefined });

      let status: ProcessorHealthOutput['statuses'][number]['status'] = 'ok';
      const reasons: string[] = [];
      for (const s of subStates) {
        status = StatusMapper.escalate(status, s.status);
        if (s.status !== 'ok' && s.reason) reasons.push(s.reason);
      }
      out.statuses.push({ item_id: id, label: iface.name, status, data: reasons.join(', ') });
      out.data[id] = this.hsEntryWithItems(iface.name, subStates);
    }
    return out;
  }

  override generatePerformance(data: F5FetchedData, timestamp: number): PerformanceLayer {
    const perf: PerformanceLayer = {};
    for (const iface of data.interfaces) {
      const id = ObjectHierarchyHelper.physicalItemId(this.hostcfgId, iface.name);
      const speedBps = iface.speedMbps != null ? iface.speedMbps * 1_000_000 : null;
      const bitsInRate = this.ratePerSec(id, 'bits_in', iface.bitsIn);
      const bitsOutRate = this.ratePerSec(id, 'bits_out', iface.bitsOut);
      const pktsInRate = this.ratePerSec(id, 'pkts_in', iface.pktsIn);
      const pktsOutRate = this.ratePerSec(id, 'pkts_out', iface.pktsOut);
      this.addPerf(perf, PhysicalProcessor.SUBSYSTEM, id, timestamp, {
        bits_data_in: bitsInRate,
        bits_data_out: bitsOutRate,
        data_in: bitsInRate != null ? bitsInRate / 8 : null,
        data_out: bitsOutRate != null ? bitsOutRate / 8 : null,
        // F5's interface stats have no unicast/multicast/broadcast class
        // breakdown, so the total packet rate is stored as unicast_pkts_*
        // (the LAN standard packet columns, as FortiGate's InterfaceProcessor).
        unicast_pkts_in: pktsInRate,
        unicast_pkts_out: pktsOutRate,
        // F5 reports one combined counter per direction pair, not split by
        // in/out like FortiGate's rx_errors/tx_errors - single metrics.
        errors: this.ratePerSec(id, 'errors_all', iface.errorsAll),
        discards: this.ratePerSec(id, 'drops_all', iface.dropsAll),
        utilization_in: bitsInRate != null && speedBps ? (bitsInRate * 100) / speedBps : null,
        utilization_out: bitsOutRate != null && speedBps ? (bitsOutRate * 100) / speedBps : null,
      });
    }
    return perf;
  }
}
