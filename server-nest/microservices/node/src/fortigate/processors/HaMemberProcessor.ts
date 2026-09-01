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
import type { FortigateFetchedData, FortigateHaChecksum } from '../Types';

/**
 * HA member processor. One ObjectItem per cluster member from
 * `system/ha-statistics`. Roles (primary/secondary) come from `ha-checksums`
 * (`is_root_master`/`is_manage_master`). `ha-peer` (FortiOS 7.4+) is used to
 * see whether the secondary is reachable from the primary's perspective via
 * the `master`/`primary` flags.
 *
 * Field naming verified against probe parser (system_ha_statistics.go):
 *   sessions, tnow, tpacket, tbyte, vir_usage, intr_usage, net_usage,
 *   cpu_usage, mem_usage. NOTE: FortiOS field is `mem_usage`, not
 *   `memory_usage`.
 */
export class HaMemberProcessor extends BaseProcessor {
  static readonly SUBSYSTEM = 'hamember';

  override generateArchitecture(data: FortigateFetchedData): ArchitectureNode[] {
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    return (data.ha || []).map(m => {
      const id = ObjectHierarchyHelper.haMemberItemId(this.hostcfgId, m.serial_no || 'unknown');
      const role = this.isMaster(data.haChecksums, m.serial_no) ? 'PRIMARY' : 'SECONDARY';
      const label = `${m.hostname || m.serial_no || 'member'} (${role})`;
      return ObjectHierarchyHelper.createNode(id, label, HaMemberProcessor.SUBSYSTEM, m.serial_no || id, [deviceId]);
    });
  }

  override generateConfiguration(data: FortigateFetchedData): ConfigurationLayer {
    const out: ConfigurationLayer = {};
    const haConfig = data.haConfig;
    const haPeerByName = new Map(data.haPeer.map(p => [p.serial_no || '', p]));
    for (const m of data.ha || []) {
      const id = ObjectHierarchyHelper.haMemberItemId(this.hostcfgId, m.serial_no || 'unknown');
      const peer = haPeerByName.get(m.serial_no || '');
      const isMaster = this.isMaster(data.haChecksums, m.serial_no);
      const isManageMaster = this.isManageMaster(data.haChecksums, m.serial_no);
      out[id] = {
        hostname: this.str(m.hostname),
        serial: this.str(m.serial_no),
        group_id: haConfig?.group_id != null ? String(haConfig.group_id) : '',
        group_name: this.str(haConfig?.group_name),
        vcluster_id: peer?.vcluster_id != null ? String(peer.vcluster_id) : '',
        priority: peer?.priority != null ? String(peer.priority) : '',
        is_manage_master: this.boolStr(isManageMaster),
        is_root_master: this.boolStr(isMaster),
        ha_mode: this.str(haConfig?.mode),
      };
    }
    return out;
  }

  override generateHealthStatus(data: FortigateFetchedData): ProcessorHealthOutput {
    const out: ProcessorHealthOutput = { statuses: [], data: {} };
    const checksums = data.haChecksums || [];
    // Reference is the `all` checksum of the primary member (or first member
    // when no primary flag is set).
    const referenceMember = checksums.find(c => c.is_root_master) || checksums[0];
    const referenceChecksum = referenceMember?.checksum?.['all'];
    const peerByName = new Map(data.haPeer.map(p => [p.serial_no || '', p]));
    for (const m of data.ha || []) {
      const id = ObjectHierarchyHelper.haMemberItemId(this.hostcfgId, m.serial_no || 'unknown');
      const label = `${m.hostname || m.serial_no || 'member'}`;
      let status: ProcessorHealthOutput['statuses'][number]['status'] = 'ok';
      let reason = '';
      const subStates: HealthSubState[] = [];
      const memberChecksum = checksums.find(c => c.serial_no === m.serial_no);
      const memberAll = memberChecksum?.checksum?.['all'];
      if (referenceChecksum && memberAll && memberAll !== referenceChecksum) {
        status = 'warning';
        reason = 'HA checksum mismatch';
      }
      // For non-master members: when ha-peer reports primary=false AND
      // master=false, the peer hasn't been observed by the primary -- treat
      // as connection error.
      const peer = peerByName.get(m.serial_no || '');
      const isMaster = this.isMaster(checksums, m.serial_no);
      if (peer && !isMaster && peer.master === false && peer.primary === false) {
        status = StatusMapper.escalate(status, 'error');
        reason = 'HA peer not reachable';
      }
      subStates.push({
        category: 'ha',
        key: 'checksum',
        label: 'Checksum',
        status: referenceChecksum && memberAll && memberAll !== referenceChecksum ? 'warning' : 'ok',
        reason: referenceChecksum && memberAll && memberAll !== referenceChecksum ? 'HA checksum mismatch' : '',
      });
      subStates.push({
        category: 'ha',
        key: 'peer_reachable',
        label: 'Peer Reachability',
        status: peer && !isMaster && peer.master === false && peer.primary === false ? 'error' : 'ok',
        reason: peer && !isMaster && peer.master === false && peer.primary === false ? 'HA peer not reachable' : '',
      });
      subStates.push({
        category: 'ha',
        key: 'role',
        label: 'Role',
        status: 'ok',
        reason: isMaster ? 'Primary member' : 'Secondary member',
      });
      out.statuses.push({ item_id: id, label, status, data: reason });
      out.data[id] = this.hsEntryWithItems(label, subStates, reason);
    }
    return out;
  }

  override generatePerformance(data: FortigateFetchedData, timestamp: number): PerformanceLayer {
    const perf: PerformanceLayer = {};
    for (const m of data.ha || []) {
      const id = ObjectHierarchyHelper.haMemberItemId(this.hostcfgId, m.serial_no || 'unknown');

      // ha-statistics gauges are already percentages / current values --
      // safe to pass through. The cumulative ones (tpacket, tbyte,
      // vir_usage, intr_usage) need rate computation.
      const pktRate = this.ratePerSec(id, 'tpacket',   m.tpacket ?? null);
      const byteRate = this.ratePerSec(id, 'tbyte',    m.tbyte ?? null);
      const virRate = this.ratePerSec(id, 'vir_usage', m.vir_usage ?? null);
      const ipsRate = this.ratePerSec(id, 'intr_usage', m.intr_usage ?? null);

      this.addPerf(perf, HaMemberProcessor.SUBSYSTEM, id, timestamp, {
        cpu_usage:           StatusMapper.sanitizePercent(m.cpu_usage ?? null),
        memory_used_percent: StatusMapper.sanitizePercent(m.mem_usage ?? null),
        network_usage:       m.net_usage != null ? m.net_usage / 100 : null,
        sessions_total:      m.sessions ?? null,
        packet_rate:         pktRate,
        data_rate:           byteRate,
        virus_events_total:  virRate,
        ips_events_total:    ipsRate,
      });
    }
    return perf;
  }

  // -------- helpers --------

  private isMaster(checksums: FortigateHaChecksum[], serial: string | undefined): boolean {
    const c = checksums.find(x => x.serial_no === serial);
    return Boolean(c?.is_root_master);
  }

  private isManageMaster(checksums: FortigateHaChecksum[], serial: string | undefined): boolean {
    const c = checksums.find(x => x.serial_no === serial);
    return Boolean(c?.is_manage_master);
  }
}
