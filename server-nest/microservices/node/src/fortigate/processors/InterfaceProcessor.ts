import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import { StatusMapper } from '../helpers/StatusMapper';
import { joinValidIps, joinValidMacs } from '../helpers/NetworkAddressHelper';
import {
  BaseProcessor,
  type ArchitectureNode,
  type ConfigurationLayer,
  type HealthSubState,
  type PerformanceLayer,
  type ProcessorHealthOutput,
} from './BaseProcessor';
import {
  buildMemberNames,
  cmdbInterfaceKey,
  computeInterfaceTrafficMeta,
} from '../helpers/InterfaceTrafficFilter';
import type { FortigateFetchedData, FortigateInterface } from '../Types';

/**
 * Interface kind classification. Routes a single FortigateInterface into
 * one of four logical subsystems based on its FortiOS-reported attributes.
 */
type InterfaceKind = 'physical' | 'vlan' | 'portchannel' | 'tunnel';

/**
 * Interfaces (physical / VLAN / aggregate / tunnel). Splits FortiOS
 * `interface/select` rows into four NG subsystems so the UI menu groups
 * them into separate folders (Port / VLAN / Port Channel / Tunnel).
 *
 * Routing rules (in order; first match wins):
 *   1. `aggregate === 'lacp'`   -> portchannel
 *   2. `vlanid != null` OR `parent_interface` set -> vlan
 *   3. name matches /^(ssl\.|tunnel_|to-)/ -> tunnel
 *   4. anything else                       -> physical
 *
 * NPU vlinks (`npu0_vlink*`) and HA heartbeat (`ha1`/`ha2`) stay under
 * `physical` -- they are technically physical-ish ports that admins can
 * still want to monitor for traffic anomalies.
 */
export class InterfaceProcessor extends BaseProcessor {
  // Default subsystem kept for backward compat (LAN fleet pages still target
  // 'physical'). Other kinds get their own subsystem dynamically.
  static readonly SUBSYSTEM = 'physical';

  override generateArchitecture(data: FortigateFetchedData): ArchitectureNode[] {
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    return (data.interfaces || []).map(i => this.buildNode(i, deviceId));
  }

  override generateConfiguration(data: FortigateFetchedData): ConfigurationLayer {
    const out: ConfigurationLayer = {};
    const cmdbByKey = data.interfaceConfigs || new Map();
    const memberNames = buildMemberNames(data.interfaces || [], cmdbByKey);
    const cmdbAvailable = data.cmdbInterfaceAvailable === true;

    for (const iface of data.interfaces || []) {
      const itemId = this.itemIdForInstance(iface);
      const sfp = (data.transceivers || []).find(t => t.interface === iface.name);
      const linkUp = iface.link === true;
      const linkText = linkUp ? 'up' : 'down';
      const cmdb = cmdbByKey.get(cmdbInterfaceKey(iface.vdom, iface.name));
      const trafficMeta = computeInterfaceTrafficMeta(iface, cmdb, memberNames, cmdbAvailable);
      const cmdbAdmin = cmdb?.status?.trim();
      // Field names align with `Lan.technology.fortigate.<subsystem>.configuration`
      // in server-nest/src/service/metrics/class/Lan.ts. Renaming any key here
      // requires the corresponding update in Lan.ts so the UI table can render.
      out[itemId] = {
        vdom: this.str(iface.vdom),
        alias: this.str(iface.alias || cmdb?.alias),
        description: this.str(cmdb?.description || iface.alias),
        speed: iface.speed != null ? String(iface.speed * 1_000_000) : '',
        duplex: this.str(iface.duplex),
        working_state: linkUp ? 'used' : 'unused',
        operational_status: linkText,
        admin_status: cmdbAdmin || linkText,
        vlan_id: iface.vlanid != null ? String(iface.vlanid) : '',
        // Cisco/lan share `vlan_id_list` semantics for the table header. For
        // FortiGate VLAN sub-interfaces this is just the assigned VLAN id.
        vlan_id_list: iface.vlanid != null ? String(iface.vlanid) : '',
        parent_interface: this.str(iface.parent_interface),
        aggregate_type: this.str(iface.aggregate),
        aggregate_member: Array.isArray(iface.aggregate_member)
          ? iface.aggregate_member.join(',')
          : '',
        port_channel_members: Array.isArray(iface.aggregate_member)
          ? iface.aggregate_member.join(',')
          : '',
        ip_address: joinValidIps([iface.ip]),
        mac_address: joinValidMacs([iface.mac]),
        sfp_present: sfp ? '1' : '0',
        sfp_vendor: this.str(sfp?.vendor),
        sfp_model: this.str(sfp?.vendor_part_number),
        ...trafficMeta,
      };
    }
    return out;
  }

  override generateHealthStatus(data: FortigateFetchedData): ProcessorHealthOutput {
    const out: ProcessorHealthOutput = { statuses: [], data: {} };
    for (const iface of data.interfaces || []) {
      const itemId = this.itemIdForInstance(iface);
      const label = iface.alias || iface.name;
      const subStates: HealthSubState[] = [];
      const linkState = StatusMapper.mapInterfaceLink(iface.link, true);
      subStates.push({
        category: 'interfaces',
        key: 'link',
        label: 'Link',
        status: linkState.status,
        reason: linkState.reason,
      });

      const cmdb = (data.interfaceConfigs || new Map()).get(
        cmdbInterfaceKey(iface.vdom, iface.name),
      );
      const isUplink = (cmdb?.role || '').toLowerCase() === 'wan'
        || (cmdb?.role || '').toLowerCase() === 'dmz'
        || this.isWanInterface(iface.name || iface.alias || '');
      const wanDown = isUplink && iface.link === false;
      subStates.push({
        category: 'interfaces',
        key: 'uplink_down',
        label: 'Uplink',
        status: wanDown ? 'error' : 'ok',
        reason: wanDown ? 'WAN uplink down' : '',
      });

      const totalPackets = (iface.rx_packets ?? 0) + (iface.tx_packets ?? 0);
      const totalErrors = (iface.rx_errors ?? 0) + (iface.tx_errors ?? 0);
      const errorRatePct = totalPackets > 0 ? (totalErrors / totalPackets) * 100 : null;
      const errorState = StatusMapper.mapThreshold(errorRatePct, 1, 5, 'Interface error rate', '%');
      subStates.push({
        category: 'interfaces',
        key: 'error_rate',
        label: 'Error Rate',
        status: errorState.status,
        reason: errorState.reason,
        value: errorRatePct ?? undefined,
      });

      let status: ProcessorHealthOutput['statuses'][number]['status'] = 'ok';
      const reasons: string[] = [];
      for (const item of subStates) {
        status = StatusMapper.escalate(status, item.status);
        if (item.status !== 'ok' && item.reason) reasons.push(item.reason);
      }
      out.statuses.push({ item_id: itemId, label, status, data: reasons.join(', ') });
      out.data[itemId] = this.hsEntryWithItems(label, subStates);
    }
    return out;
  }

  override generatePerformance(data: FortigateFetchedData, timestamp: number): PerformanceLayer {
    const perf: PerformanceLayer = {};
    for (const iface of data.interfaces || []) {
      const subsystem = this.kindToSubsystem(InterfaceProcessor.classify(iface));
      const itemId = this.itemIdForInstance(iface);
      const speedBps = iface.speed != null ? iface.speed * 1_000_000 : null;

      // FortiOS counters are cumulative since boot. Convert to per-second
      // rates so they match the units expected by the LAN subsystem
      // entities (data_in / bits_data_in are byte/bit rates, not totals).
      // First fetch returns null until baseline is laid down.
      const rxBytesRate  = this.ratePerSec(itemId, 'rx_bytes',   iface.rx_bytes);
      const txBytesRate  = this.ratePerSec(itemId, 'tx_bytes',   iface.tx_bytes);
      const rxPktsRate   = this.ratePerSec(itemId, 'rx_packets', iface.rx_packets);
      const txPktsRate   = this.ratePerSec(itemId, 'tx_packets', iface.tx_packets);
      const rxErrorsRate = this.ratePerSec(itemId, 'rx_errors',  iface.rx_errors);
      const txErrorsRate = this.ratePerSec(itemId, 'tx_errors',  iface.tx_errors);

      const utilIn  = rxBytesRate != null && speedBps && speedBps > 0
        ? (rxBytesRate * 8 * 100) / speedBps : null;
      const utilOut = txBytesRate != null && speedBps && speedBps > 0
        ? (txBytesRate * 8 * 100) / speedBps : null;

      this.addPerf(perf, subsystem, itemId, timestamp, {
        bits_data_in:  rxBytesRate != null ? rxBytesRate * 8 : null,
        bits_data_out: txBytesRate != null ? txBytesRate * 8 : null,
        data_in:       rxBytesRate,
        data_out:      txBytesRate,
        error_in:      rxErrorsRate,
        error_out:     txErrorsRate,
        pkts_in:       rxPktsRate,
        pkts_out:      txPktsRate,
        // FortiOS `system/interface/select` does not split packets into
        // unicast/multicast/broadcast classes, so we project total packet
        // rate onto `unicast_pkts_*` (the cross-tech LAN fleet "Packet"
        // tabs reference unicast columns). On a firewall the vast majority
        // of forwarded traffic is unicast, so this is a faithful proxy.
        unicast_pkts_in:  rxPktsRate,
        unicast_pkts_out: txPktsRate,
        // FortiOS `interface/select` has no discard/drop counters — omit
        // discards_in/out (UI hides Discards tabs for FortiGate).
        utilization_in:  utilIn,
        utilization_out: utilOut,
      });
    }
    return perf;
  }

  // ------------- Internals -------------

  /** Build a subsystem-specific item_id for a given interface row. */
  static itemIdFor(hostcfgId: string, iface: FortigateInterface): string {
    const kind = InterfaceProcessor.classify(iface);
    switch (kind) {
      case 'vlan':
        return ObjectHierarchyHelper.vlanInterfaceItemId(hostcfgId, iface.vdom, iface.name);
      case 'portchannel':
        return ObjectHierarchyHelper.portChannelItemId(hostcfgId, iface.vdom, iface.name);
      case 'tunnel':
        return ObjectHierarchyHelper.tunnelInterfaceItemId(hostcfgId, iface.vdom, iface.name);
      case 'physical':
      default:
        return ObjectHierarchyHelper.interfaceItemId(hostcfgId, iface.vdom, iface.name);
    }
  }

  /** Classify an interface row into one of four logical kinds. */
  static classify(iface: FortigateInterface): InterfaceKind {
    if (iface.aggregate === 'lacp') return 'portchannel';
    if (iface.vlanid != null || iface.parent_interface) return 'vlan';
    const name = iface.name || '';
    if (/^(ssl\.|tunnel_|to-)/i.test(name)) return 'tunnel';
    return 'physical';
  }

  private itemIdForInstance(iface: FortigateInterface): string {
    return InterfaceProcessor.itemIdFor(this.hostcfgId, iface);
  }

  private buildNode(iface: FortigateInterface, deviceId: string): ArchitectureNode {
    const kind = InterfaceProcessor.classify(iface);
    const subsystem = this.kindToSubsystem(kind);
    const itemId = InterfaceProcessor.itemIdFor(this.hostcfgId, iface);
    const label = iface.alias || iface.name;
    const vdomId = ObjectHierarchyHelper.vdomItemId(this.hostcfgId, iface.vdom || 'root');
    return ObjectHierarchyHelper.createNode(
      itemId,
      label,
      subsystem,
      iface.name,
      [deviceId, vdomId],
    );
  }

  private kindToSubsystem(kind: InterfaceKind): string {
    return kind; // 1:1 mapping to subsystem name
  }

  private isWanInterface(label: string): boolean {
    const n = label.toLowerCase().replace(/^\(|\)$/g, '').trim();
    if (!n) return false;
    if (/^wan\d/.test(n) || n.startsWith('wan')) return true;
    if (n.includes('fortilink')) return true;
    if (/^agg\d/.test(n) || n.startsWith('aggregate')) return true;
    if (n === 'modem') return true;
    return false;
  }
}
