import { CHART_TYPE } from "@const/pageResponse.constants";
import { IStorageSubsystem, ITechnologyHwType } from "../../Classes";
import { metricTypes } from "../../Definitions";
import { Color } from "@const/color.constants";
import { defaultOverview } from './common/shared';
import { lanMetrics } from './common/metrics';
import { juniperPortTabs, juniperVlanTabs } from './common/helpers';

export const juniper: ITechnologyHwType<IStorageSubsystem> = {
  label: 'Juniper',
  subsystems: {
    device: {
      label: 'Device',
      pingable: true,
      healthStatus: true,
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['product_name', 'model', 'package_info', 'os_version', 'serial', 'up_time', 'sysLocation'] },
            'Network': { keys: ['hostname', 'ip_address'] },
            'Ports': { keys: ['total_ports', 'isl_ports', 'unused_ports'] },
          },
          healthStatus: true,
        },
        graphs: [
          ...defaultOverview.graphs,
          {
            label: 'CPU Usage',
            partialMetrics: [
              { metric: 'cpu_usage', type: CHART_TYPE.line, stacked: false },
            ],
          },
          {
            label: 'Memory Usage',
            partialMetrics: [
              { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false },
            ],
          },
        ],
        performanceTable: {
          subsystem: 'physical',
          metrics: [
            'data_in', 'data_out',
            'unicast_pkts_in', 'unicast_pkts_out',
            'error_in', 'error_out',
            'discards_in', 'discards_out',
          ],
        },
      },
      totals: {},
      single: {
        cpu: {
          label: 'CPU',
          metrics: [
            { ...lanMetrics.cpu_user, label: "User", type: CHART_TYPE.area, stacked: true, order: 0, color: Color.juniper.cpu.user },
            { ...lanMetrics.cpu_system, label: "System", type: CHART_TYPE.area, stacked: true, order: 1, color: Color.juniper.cpu.system },
            { ...lanMetrics.cpu_background, label: "Background", type: CHART_TYPE.area, stacked: true, order: 2, color: Color.juniper.cpu.background },
            { ...lanMetrics.cpu_interrupt, label: "Interrupt", type: CHART_TYPE.area, stacked: true, order: 3, color: Color.juniper.cpu.interrupt },
            { ...lanMetrics.cpu_idle, label: "Idle", type: CHART_TYPE.area, stacked: true, order: 4, color: Color.juniper.cpu.idle },
          ],
        },
        cpu_usage: {
          label: 'CPU %',
          metrics: [
            { ...lanMetrics.cpu_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.juniper.cpu.usage },
          ],
        },
        memory: {
          label: 'Memory',
          metrics: [
            { ...lanMetrics.memory_used_percent, type: CHART_TYPE.line, stacked: false, order: 0 },
          ],
        },
      },
      metrics: {
        cpu_user: lanMetrics.cpu_user,
        cpu_background: lanMetrics.cpu_background,
        cpu_system: lanMetrics.cpu_system,
        cpu_interrupt: lanMetrics.cpu_interrupt,
        cpu_idle: lanMetrics.cpu_idle,
        cpu_usage: lanMetrics.cpu_usage,
        memory_used_percent: lanMetrics.memory_used_percent,
        bits_data_in: lanMetrics.bits_data_in,
        bits_data_out: lanMetrics.bits_data_out,
        data_in: lanMetrics.data_in,
        data_out: lanMetrics.data_out,
        unicast_pkts_in: lanMetrics.unicast_pkts_in,
        unicast_pkts_out: lanMetrics.unicast_pkts_out,
        error_in: lanMetrics.error_in,
        error_out: lanMetrics.error_out,
        discards_in: lanMetrics.discards_in,
        discards_out: lanMetrics.discards_out,
      },
      configuration: {
        serial: { label: 'Serial' },
        hostname: { label: 'Hostname', detection: true },
        ip_address: { label: 'IP address', detection: true },
        model: { label: 'Model' },
        product_name: { label: 'Product' },
        package_info: { label: 'Software Package' },
        os_version: { label: 'OS Version', detection: true },
        status: { label: 'Status', detection: true },
        up_time: { label: 'Days up' },
        sysLocation: { label: 'Location' },
        total_ports: { label: 'Total ports', detection: true },
        isl_ports: { label: 'ISL ports', detection: true },
        unused_ports: { label: 'Unused ports', detection: true },
      },
    },
    physical: {
      label: 'Port',
      aliases: true,
      healthStatus: true,
      configuration: {
        name: { label: 'Name' },
        admin_status: { label: 'Admin status', detection: true },
        operational_status: { label: 'Operational status', detection: true },
        speed: {
          label: 'Speed',
          ...metricTypes.network_speed,
          decimal: 0,
          detection: true,
        },
        mac_address: { label: 'MAC address' },
        hardware_physical_address: { label: 'Hardware MAC address' },
        portchannel: { label: 'Port Channel', detection: true },
        vlan_id_list: { label: 'VLAN IDs', type: 'string', detection: true },
        vlan_name_list: { label: 'VLAN names', type: 'string', detection: true },
      },
      ...juniperPortTabs(),
    },
    portchannel: {
      label: 'Port Channel',
      aliases: true,
      healthStatus: true,
      configuration: {
        name: { label: 'Name' },
        admin_status: { label: 'Admin status', detection: true },
        operational_status: { label: 'Operational status', detection: true },
        speed: {
          label: 'Speed',
          ...metricTypes.network_speed,
          decimal: 0,
          detection: true,
        },
        members: { label: 'Members' },
        working_member_count: { label: 'Working Members' },
        lacp: { label: 'LACP' },
        lacp_mode: { label: 'LACP Mode', detection: true },
        mac_address: { label: 'MAC address' },
        vlan_id_list: { label: 'VLAN IDs', type: 'string', detection: true },
        vlan_name_list: { label: 'VLAN names', type: 'string', detection: true },
      },
      ...juniperPortTabs(),
    },
    vlan: {
      label: 'VLAN',
      aliases: true,
      healthStatus: true,
      configuration: {
        name: { label: 'Name' },
        vlan_id: { label: 'VLAN ID', detection: true },
        routing_instance: { label: 'Routing instance' },
        members: { label: 'Members' },
        l3_interface: { label: 'L3 interface' },
        ip_address: { label: 'IP address' },
        admin_status: { label: 'Admin status', detection: true },
        operational_status: { label: 'Operational status', detection: true },
      },
      ...juniperVlanTabs(),
    },
  },
};
