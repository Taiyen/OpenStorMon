import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import { StatusMapper } from '../helpers/StatusMapper';
import { joinValidIps } from '../helpers/NetworkAddressHelper';
import {
  BaseProcessor,
  type ArchitectureNode,
  type ConfigurationLayer,
  type HealthSubState,
  type PerformanceLayer,
  type ProcessorHealthOutput,
} from './BaseProcessor';
import type { FortigateFetchedData, FortigateManagedSwitchPort } from '../Types';

/**
 * FortiSwitch (managed-switch) processor. Switch object is configuration-only
 * -- no metric table. Per-port performance lives in
 * `ManagedSwitchPortProcessor`. This processor is responsible for the
 * managed-switch ObjectItems and their child switch-port nodes.
 * Switch parent chain: [fortigate device]. Port parent chain: [switch device]
 * only — ports must not be direct children of the FortiGate device so shared
 * Summary/performanceTable queries (parent + subsystem physical) stay correct.
 *
 * Output hw_type: 'fortiswitch' (different from the rest of the microservice,
 * which emits 'fortigate'). Switches share the parent FortiGate's hostcfg_id
 * via HostcfgRelation -- there is no per-switch hostcfg / form.
 */
export class ManagedSwitchProcessor extends BaseProcessor {
  static readonly HW_TYPE = 'fortiswitch';
  static readonly SUBSYSTEM = 'device';
  static readonly PORT_SUBSYSTEM = 'physical';
  static readonly OUTPUT_HW_TYPE = 'fortiswitch';

  /** Menu label: name -> switch-id alias -> health alias -> description -> serial. */
  static switchLabel(sw: { name?: string; switch_id?: string; health_alias?: string; description?: string; serial?: string }): string {
    return sw.name || sw.switch_id || sw.health_alias || sw.description || sw.serial || 'unknown';
  }

  /**
   * Port label: plain `portName`, with a Cisco-style `[description]` suffix
   * when the CMDB port description is set (e.g. `port1 [Uplink to core]`).
   * No switch-name prefix: the port ObjectItem's parent is already the
   * switch (see generateArchitecture -- parent chain [swId], never the
   * FortiGate device), so the switch is unambiguous from menu/table context
   * and repeating it in the label is redundant.
   */
  static portLabel(portName: string, description?: string): string {
    const desc = description?.trim();
    return desc ? `${portName} [${desc}]` : portName;
  }

  override generateArchitecture(data: FortigateFetchedData): ArchitectureNode[] {
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    const out: ArchitectureNode[] = [];
    for (const sw of data.managedSwitches || []) {
      const swKey = sw.serial || sw.name || 'unknown';
      const swId = ObjectHierarchyHelper.managedSwitchItemId(this.hostcfgId, swKey);
      const swLabel = ManagedSwitchProcessor.switchLabel(sw);
      out.push(
        ObjectHierarchyHelper.createNode(
          swId,
          swLabel,
          ManagedSwitchProcessor.SUBSYSTEM,
          sw.serial || swId,
          [deviceId],
          ManagedSwitchProcessor.HW_TYPE,
        ),
      );
      for (const port of sw.ports || []) {
        const portName = port.interface_name || 'port';
        const portId = ObjectHierarchyHelper.managedSwitchPortItemId(this.hostcfgId, sw.serial || 'unknown', portName);
        const portLabel = ManagedSwitchProcessor.portLabel(portName, port.description);
        out.push(
          ObjectHierarchyHelper.createNode(
            portId,
            portLabel,
            ManagedSwitchProcessor.PORT_SUBSYSTEM,
            portName,
            [swId],
            ManagedSwitchProcessor.HW_TYPE,
          ),
        );
      }
    }
    return out;
  }

  override generateConfiguration(data: FortigateFetchedData): ConfigurationLayer {
    const out: ConfigurationLayer = {};
    for (const sw of data.managedSwitches || []) {
      const swKey = sw.serial || sw.name || 'unknown';
      const swId = ObjectHierarchyHelper.managedSwitchItemId(this.hostcfgId, swKey);
      const joinTimeRaw = sw.join_time_raw != null && sw.join_time_raw > 0 ? sw.join_time_raw : undefined;
      const ports = sw.ports || [];
      const portStats = this.countManagedSwitchPorts(ports);
      const osVersion = this.str(sw.os_version);
      const connectingFrom = this.str(sw.connecting_from);
      out[swId] = {
        vdom: this.str(sw.vdom),
        switch_name: ManagedSwitchProcessor.switchLabel(sw),
        serial: this.str(sw.serial),
        os_version: osVersion,
        state: this.str(sw.state),
        connection_status: this.str(sw.status),
        port_count: portStats.total_ports,
        max_poe_budget_watt: sw.max_poe_budget != null ? String(sw.max_poe_budget) : '',
        connecting_from: connectingFrom,
        join_time: this.str(sw.join_time),
        join_time_raw: joinTimeRaw != null ? String(joinTimeRaw) : '',
        uptime: this.formatUptime(sw.uptime),
        fortilink_interface: this.str(sw.fgt_peer_intf_name),
        // Menu gating for System (CPU/Mem/Temp): true only when /health merge filled at least one.
        has_switch_health: this.boolStr(
          sw.cpu_usage != null || sw.mem_usage != null || sw.temperature != null,
        ),
        // Aliases for the global LAN Configuration table (LanConfigurationPage).
        ip_address: joinValidIps([connectingFrom]),
        version: osVersion,
        model: this.deriveSwitchModel(osVersion),
        total_ports: portStats.total_ports,
        isl_ports: portStats.isl_ports,
        unused_ports: portStats.unused_ports,
        // Topology builder still reads these legacy property names.
        fortigate_uplink_ip: connectingFrom,
        fortigate_uplink_iface: this.str(sw.fgt_peer_intf_name),
      };
    }
    return out;
  }

  /** Port totals for global LAN config table (Cisco property names). */
  private countManagedSwitchPorts(ports: FortigateManagedSwitchPort[]): {
    total_ports: string;
    isl_ports: string;
    unused_ports: string;
  } {
    const total = ports.length;
    let isl = 0;
    let unused = 0;
    for (const port of ports) {
      if (port.isl_peer_device_name?.trim()) isl++;
      if ((port.status || '').toLowerCase() !== 'up') unused++;
    }
    return {
      total_ports: String(total),
      isl_ports: String(isl),
      unused_ports: String(unused),
    };
  }

  /** Model prefix from FortiOS os_version (e.g. S124EF from S124EF-v6.4.6-build470). */
  private deriveSwitchModel(osVersion: string): string {
    if (!osVersion) return '';
    const dash = osVersion.indexOf('-');
    return dash > 0 ? osVersion.slice(0, dash) : osVersion;
  }

  /** Seconds -> human-readable uptime string, e.g. "12d 4h 30m" (empty if absent). */
  private formatUptime(seconds: number | undefined): string {
    if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return '';
    const total = Math.floor(seconds);
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const parts: string[] = [];
    if (days > 0) parts.push(`${days}d`);
    if (hours > 0) parts.push(`${hours}h`);
    parts.push(`${minutes}m`);
    return parts.join(' ');
  }

  override generateHealthStatus(data: FortigateFetchedData): ProcessorHealthOutput {
    const out: ProcessorHealthOutput = { statuses: [], data: {} };
    for (const sw of data.managedSwitches || []) {
      const swKey = sw.serial || sw.name || 'unknown';
      const swId = ObjectHierarchyHelper.managedSwitchItemId(this.hostcfgId, swKey);
      const label = ManagedSwitchProcessor.switchLabel(sw);
      const subStates: HealthSubState[] = [];

      const connState = StatusMapper.mapManagedSwitch(sw.status || sw.state);
      subStates.push({
        category: 'switch',
        key: 'connection_status',
        label: 'Connection Status',
        status: connState.status,
        reason: connState.reason,
      });

      const fanState = StatusMapper.mapSwitchFan(sw.fan_status);
      subStates.push({
        category: 'switch',
        key: 'fan_status',
        label: 'Fan Status',
        status: fanState.status,
        reason: fanState.reason,
      });

      const overallState = StatusMapper.mapSwitchOverallHealth(sw.overall_health);
      subStates.push({
        category: 'switch',
        key: 'overall_health',
        label: 'Overall Health',
        status: overallState.status,
        reason: overallState.reason,
      });

      let status: ProcessorHealthOutput['statuses'][number]['status'] = 'ok';
      const reasons: string[] = [];
      for (const item of subStates) {
        status = StatusMapper.escalate(status, item.status);
        if (item.status !== 'ok' && item.reason) reasons.push(item.reason);
      }
      out.statuses.push({ item_id: swId, label, status, data: reasons.join(', ') });
      out.data[swId] = this.hsEntryWithItems(label, subStates, connState.reason);
    }
    return out;
  }

  /**
   * Per-switch performance from managed-switch/health: CPU %, memory %,
   * temperature. Routed to the `fortiswitch/device` bucket via OUTPUT_HW_TYPE;
   * the aggregator merges these onto the device row alongside the port rollup.
   */
  override generatePerformance(data: FortigateFetchedData, timestamp: number): PerformanceLayer {
    const perf: PerformanceLayer = {};
    for (const sw of data.managedSwitches || []) {
      const swKey = sw.serial || sw.name || 'unknown';
      const swId = ObjectHierarchyHelper.managedSwitchItemId(this.hostcfgId, swKey);
      this.addPerf(perf, ManagedSwitchProcessor.SUBSYSTEM, swId, timestamp, {
        cpu_usage: sw.cpu_usage,
        memory_used_percent: sw.mem_usage,
        temperature: sw.temperature,
      });
    }
    return perf;
  }
}
