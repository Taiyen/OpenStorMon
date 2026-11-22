import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import { StatusMapper } from '../helpers/StatusMapper';
import { ManagedSwitchProcessor } from './ManagedSwitchProcessor';
import {
  BaseProcessor,
  type ConfigurationLayer,
  type PerformanceLayer,
  type ProcessorHealthOutput,
} from './BaseProcessor';
import type { FortigateFetchedData } from '../Types';

/**
 * Per-port processor for FortiSwitch ports (hw_type 'fortiswitch',
 * subsystem 'physical'). The ObjectItems themselves are created by
 * `ManagedSwitchProcessor` (parent chain [device, managed-switch]); this
 * processor contributes only health, configuration, and performance, and
 * routes its perf output into the 'fortiswitch' top-level partition via
 * `OUTPUT_HW_TYPE`.
 */
export class ManagedSwitchPortProcessor extends BaseProcessor {
  static readonly SUBSYSTEM = 'physical';
  static readonly OUTPUT_HW_TYPE = 'fortiswitch';

  override generateConfiguration(data: FortigateFetchedData): ConfigurationLayer {
    const out: ConfigurationLayer = {};
    for (const sw of data.managedSwitches || []) {
      for (const port of sw.ports || []) {
        const portName = port.interface_name || 'port';
        const id = ObjectHierarchyHelper.managedSwitchPortItemId(this.hostcfgId, sw.serial || 'unknown', portName);
        const linkUp = (port.status || '').toLowerCase() === 'up';
        out[id] = {
          switch_serial: this.str(sw.serial),
          port_name: this.str(port.interface_name),
          description: this.str(port.description),
          duplex: this.str(port.duplex),
          working_state: linkUp ? 'used' : 'unused',
          link_status: this.str(port.status),
          admin_status: this.str(port.status),
          speed_mbps: port.speed != null ? String(port.speed) : '',
          // bps for network_speed widget and topology edge bandwidth hints.
          speed: port.speed != null ? String(port.speed * 1_000_000) : '',
          vlan: this.str(port.vlan),
          poe_capable: this.boolStr(port.poe_capable),
          poe_status: this.str(port.poe_status),
          poe_power_watt: port.port_power != null ? String(port.port_power) : '',
          isl_peer_device: this.str(port.isl_peer_device_name),
          isl_peer_port: this.str(port.isl_peer_port_name),
          isl_trunk_name: this.str(port.isl_peer_trunk_name),
          fgt_peer_port: this.str(port.fgt_peer_port_name),
          fgt_peer_device: this.str(port.fgt_peer_device_name),
          is_fortilink_port: this.boolStr(port.fortilink_port),
          mclag: this.boolStr(port.mclag),
          mclag_icl: this.boolStr(port.mclag_icl),
          operational_status: this.str(port.status),
          fortilink_port: this.boolStr(port.fortilink_port),
          fortigate_uplink_port: this.str(port.fgt_peer_port_name),
        };
      }
    }
    return out;
  }

  override generateHealthStatus(data: FortigateFetchedData): ProcessorHealthOutput {
    const out: ProcessorHealthOutput = { statuses: [], data: {} };
    for (const sw of data.managedSwitches || []) {
      for (const port of sw.ports || []) {
        const portName = port.interface_name || 'port';
        const id = ObjectHierarchyHelper.managedSwitchPortItemId(this.hostcfgId, sw.serial || 'unknown', portName);
        const label = ManagedSwitchProcessor.portLabel(portName, port.description);
        const result = StatusMapper.mapPortStatus(port.status);
        out.statuses.push({ item_id: id, label, status: result.status, data: result.reason });
        out.data[id] = this.hsEntry(label, result.status, result.reason);
      }
    }
    return out;
  }

  override generatePerformance(data: FortigateFetchedData, timestamp: number): PerformanceLayer {
    const perf: PerformanceLayer = {};
    for (const sw of data.managedSwitches || []) {
      for (const port of sw.ports || []) {
        const portName = port.interface_name || 'port';
        const id = ObjectHierarchyHelper.managedSwitchPortItemId(this.hostcfgId, sw.serial || 'unknown', portName);

        // FortiSwitch port stats are cumulative counters; convert all of
        // them to per-second rates using the shared CounterStateManager.
        const rxRate    = this.ratePerSec(id, 'rx_bytes',       port.rx_bytes);
        const txRate    = this.ratePerSec(id, 'tx_bytes',       port.tx_bytes);
        const rxUcast   = this.ratePerSec(id, 'rx_ucast',       port.rx_ucast);
        const txUcast   = this.ratePerSec(id, 'tx_ucast',       port.tx_ucast);
        const rxErrors  = this.ratePerSec(id, 'rx_errors',      port.rx_errors);
        const txErrors  = this.ratePerSec(id, 'tx_errors',      port.tx_errors);
        const rxDrops   = this.ratePerSec(id, 'rx_drops',       port.rx_drops);
        const txDrops   = this.ratePerSec(id, 'tx_drops',       port.tx_drops);
        const crcAlign  = this.ratePerSec(id, 'crc_alignments', port.crc_alignments);

        const speedMbps = port.speed;
        const speedBps = speedMbps != null && speedMbps > 0 ? speedMbps * 1_000_000 : undefined;
        const utilIn = rxRate != null && speedBps && speedBps > 0
          ? (rxRate * 8 * 100) / speedBps
          : null;
        const utilOut = txRate != null && speedBps && speedBps > 0
          ? (txRate * 8 * 100) / speedBps
          : null;

        this.addPerf(perf, ManagedSwitchPortProcessor.SUBSYSTEM, id, timestamp, {
          bits_data_in:       rxRate != null ? rxRate * 8 : null,
          bits_data_out:      txRate != null ? txRate * 8 : null,
          data_in:            rxRate,
          data_out:           txRate,
          utilization_in:     utilIn,
          utilization_out:    utilOut,
          unicast_pkts_in:    rxUcast,
          unicast_pkts_out:   txUcast,
          error_in:           rxErrors,
          error_out:          txErrors,
          discards_in:        rxDrops,
          discards_out:       txDrops,
          crc_errors:         crcAlign,
          power_usage:        port.port_power ?? null,
        });
      }
    }
    return perf;
  }
}
