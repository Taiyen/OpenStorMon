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

/** LACP trunk (Port Channel) processor, fed by `GET /mgmt/tm/net/trunk[/stats]` via F5Collector. */
export class PortchannelProcessor extends BaseProcessor {
  static readonly SUBSYSTEM = 'portchannel';

  override generateArchitecture(data: F5FetchedData): ArchitectureNode[] {
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    return data.trunks.map(trunk =>
      ObjectHierarchyHelper.createNode(
        ObjectHierarchyHelper.portchannelItemId(this.hostcfgId, trunk.name),
        trunk.name,
        PortchannelProcessor.SUBSYSTEM,
        trunk.name,
        [deviceId],
      ),
    );
  }

  override generateConfiguration(data: F5FetchedData): ConfigurationLayer {
    const out: ConfigurationLayer = {};
    for (const trunk of data.trunks) {
      const id = ObjectHierarchyHelper.portchannelItemId(this.hostcfgId, trunk.name);
      out[id] = {
        members: (trunk.interfaces ?? []).join(','),
        lacp: this.str(trunk.lacp),
        lacp_mode: this.str(trunk.lacpMode),
        distribution_hash: this.str(trunk.distributionHash),
        working_member_count: this.str(trunk.workingMbrCount),
      };
    }
    return out;
  }

  override generateHealthStatus(data: F5FetchedData): ProcessorHealthOutput {
    const out: ProcessorHealthOutput = { statuses: [], data: {} };
    for (const trunk of data.trunks) {
      const id = ObjectHierarchyHelper.portchannelItemId(this.hostcfgId, trunk.name);
      const subStates: HealthSubState[] = [];

      const linkState = StatusMapper.mapLinkStatus(trunk.operationalStatus);
      subStates.push({ category: 'interfaces', key: 'link', label: 'Link', status: linkState.status, reason: linkState.reason });

      const total = trunk.interfaces?.length ?? 0;
      const working = trunk.workingMbrCount ?? 0;
      const membersStatus = total === 0 || working === 0 ? 'error' : working < total ? 'warning' : 'ok';
      const membersReason = membersStatus === 'ok' ? '' : `${working} of ${total} members up`;
      subStates.push({ category: 'interfaces', key: 'members', label: 'Members', status: membersStatus, reason: membersReason, value: working });

      let status: ProcessorHealthOutput['statuses'][number]['status'] = 'ok';
      const reasons: string[] = [];
      for (const s of subStates) {
        status = StatusMapper.escalate(status, s.status);
        if (s.status !== 'ok' && s.reason) reasons.push(s.reason);
      }
      out.statuses.push({ item_id: id, label: trunk.name, status, data: reasons.join(', ') });
      out.data[id] = this.hsEntryWithItems(trunk.name, subStates);
    }
    return out;
  }

  override generatePerformance(data: F5FetchedData, timestamp: number): PerformanceLayer {
    const perf: PerformanceLayer = {};
    for (const trunk of data.trunks) {
      const id = ObjectHierarchyHelper.portchannelItemId(this.hostcfgId, trunk.name);
      const speedBps = trunk.speedMbps != null ? trunk.speedMbps * 1_000_000 : null;
      const bitsInRate = this.ratePerSec(id, 'bits_in', trunk.bitsIn);
      const bitsOutRate = this.ratePerSec(id, 'bits_out', trunk.bitsOut);
      const pktsInRate = this.ratePerSec(id, 'pkts_in', trunk.pktsIn);
      const pktsOutRate = this.ratePerSec(id, 'pkts_out', trunk.pktsOut);
      this.addPerf(perf, PortchannelProcessor.SUBSYSTEM, id, timestamp, {
        bits_data_in: bitsInRate,
        bits_data_out: bitsOutRate,
        data_in: bitsInRate != null ? bitsInRate / 8 : null,
        data_out: bitsOutRate != null ? bitsOutRate / 8 : null,
        // F5 trunk stats have no unicast/multicast/broadcast class breakdown,
        // so the total packet rate is stored as unicast_pkts_* (the LAN
        // standard packet columns). Mirrors PhysicalProcessor.
        unicast_pkts_in: pktsInRate,
        unicast_pkts_out: pktsOutRate,
        utilization_in: bitsInRate != null && speedBps ? (bitsInRate * 100) / speedBps : null,
        utilization_out: bitsOutRate != null && speedBps ? (bitsOutRate * 100) / speedBps : null,
      });
    }
    return perf;
  }
}
