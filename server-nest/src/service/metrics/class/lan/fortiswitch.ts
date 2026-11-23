import { CHART_TYPE } from "@const/pageResponse.constants";
import { IStorageSubsystem, ITechnologyHwType } from "../../Classes";
import { metricTypes } from "../../Definitions";
import { defaultOverview } from './common/shared';
import { deviceRollupMetrics, fortiswitchDeviceSingle, canonicalPortSingle } from './common/helpers';
import { lanMetrics } from './common/metrics';

// FortiSwitches are surfaced by the FortiGate microservice but live under
// their own hw_type so the menu pipeline can treat each switch as a
// top-level device (Summary / Data / Packet / ... / Port). They share the
// parent FortiGate's hostcfg_id via HostcfgRelation -> CASCADE cleanup.
export const fortiswitch: ITechnologyHwType<IStorageSubsystem> = {
  label: 'FortiSwitch',
  subsystems: {
    device: {
      label: 'FortiSwitch',
      customLinks: true,
      healthStatus: true,
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'Switch': {
              keys: [
                'switch_name', 'serial', 'os_version', 'state', 'connection_status',
                'port_count', 'max_poe_budget_watt', 'uptime',
              ],
            },
            'FortiLink': {
              keys: ['connecting_from', 'fortilink_interface', 'join_time'],
            },
          },
          healthStatus: true,
        },
        // Same as Cisco: in+out on one graph, device rollup (not per-port),
        // then device-level CPU/Memory from managed-switch/health
        // (graphs only — simpleGraphs are always rendered before graphs).
        graphs: [
          ...defaultOverview.graphs,
          { label: 'CPU',    partialMetrics: [{ metric: 'cpu_usage',           label: 'CPU',    type: CHART_TYPE.line, stacked: false }] },
          { label: 'Memory', partialMetrics: [{ metric: 'memory_used_percent', label: 'Memory', type: CHART_TYPE.line, stacked: false }] },
        ],
        performanceTable: {
          label: 'Ports',
          subsystem: 'physical',
          metrics: [
            'bits_data_in', 'bits_data_out',
            'error_in', 'error_out',
            'discards_in', 'discards_out',
          ],
        },
      },
      // Configuration columns mirror the legacy fortigate.managedswitch
      // block; the metric IDs they reference now flow through fortiswitch
      // child ports.
      configuration: {
        vdom:                   { label: 'VDOM' },
        switch_name:            { label: 'Name' },
        serial:                 { label: 'Serial' },
        os_version: { label: 'OS Version', detection: true },
        state: { label: 'State', detection: true },
        connection_status:      { label: 'Connection' },
        port_count:             { label: 'Port Count', detection: true },
        max_poe_budget_watt:    { label: 'Max PoE Budget [W]', decimal: 2 },
        connecting_from:        { label: 'Connecting from' },
        join_time:              { label: 'Join time' },
        uptime:                 { label: 'Uptime' },
        fortilink_interface:    { label: 'FortiLink interface' },
        has_switch_health: { label: 'Switch Health' },
      },
      metrics: deviceRollupMetrics(),
      totals: {},
      single: fortiswitchDeviceSingle(),
    },
    physical: {
      label: 'Port',
      aliases: true,
      configuration: {
        port_name:             { label: 'Port' },
        description:           { label: 'Description' },
        switch_serial:         { label: 'Serial' },
        link_status: { label: 'Link status', detection: true },
        vlan: { label: 'VLAN', detection: true },
        duplex: { label: 'Duplex', detection: true },
        speed_mbps:            { label: 'Speed [Mbps]', decimal: 0 },
        speed: { label: 'Speed', ...metricTypes.network_speed, decimal: 0, detection: true },
        poe_capable:           { label: 'PoE Capable' },
        poe_status: { label: 'PoE Status', detection: true },
        poe_power_watt:        { label: 'PoE Power [W]', decimal: 2 },
        isl_peer_device:       { label: 'ISL peer device' },
        isl_peer_port:         { label: 'ISL peer port' },
        isl_trunk_name:        { label: 'ISL trunk' },
        fgt_peer_port:         { label: 'FortiGate peer port' },
        fgt_peer_device:       { label: 'FortiGate peer device' },
        is_fortilink_port:     { label: 'FortiLink uplink' },
        mclag:                 { label: 'MC-LAG' },
        mclag_icl:             { label: 'MC-LAG ICL' },
        operational_status: { label: 'Operational status', detection: true },
        fortilink_port:        { label: 'FortiLink Port' },
        fortigate_uplink_port: { label: 'FortiGate Port' },
      },
      metrics: {
        bits_data_in:       lanMetrics.bits_data_in,
        bits_data_out:      lanMetrics.bits_data_out,
        data_in:            lanMetrics.data_in,
        data_out:           lanMetrics.data_out,
        utilization_in:     lanMetrics.utilization_in,
        utilization_out:    lanMetrics.utilization_out,
        power_usage:        lanMetrics.power_usage,
        unicast_pkts_in:    lanMetrics.unicast_pkts_in,
        unicast_pkts_out:   lanMetrics.unicast_pkts_out,
        error_in:           lanMetrics.error_in,
        error_out:          lanMetrics.error_out,
        discards_in:        lanMetrics.discards_in,
        discards_out:       lanMetrics.discards_out,
        crc_errors:         lanMetrics.crc_errors,
      },
      totals: {},
      single: canonicalPortSingle({ poe: true, flatPacket: true, crc: true }),
    },
  },
};
