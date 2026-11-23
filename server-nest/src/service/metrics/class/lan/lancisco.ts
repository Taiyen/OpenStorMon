import { CHART_TYPE } from "@const/pageResponse.constants";
import { IStorageSubsystem, ITechnologyHwType } from "../../Classes";
import { metricTypes } from "../../Definitions";
import { Color } from "@const/color.constants";
import { defaultTopologies, defaultOverview } from './common/shared';
import { lanMetrics } from './common/metrics';
import { canonicalPortDataTotals, canonicalPortPacketTotals, lanTrafficTotals } from './common/helpers';
import { lanTabs } from './common/tabs';

export const lancisco: ITechnologyHwType<IStorageSubsystem> = {
  label: 'LAN Cisco',
  // hwType-level on purpose: a class-level map would leak the LLDP 'lan'
  // topology tab onto FortiGate/FortiSwitch pages, which have their own
  // 'fortigate' topology stack without a per-port view
  topology: {
    topologies: defaultTopologies
  },
  subsystems: {
    device: {
      label: "Device",
      pingable: true,
      customLinks: true,
      healthStatus: true,
      template: {
        inheritFromSummary: true
      },
      overview: {
        ...defaultOverview,
        graphs: [
          {
            label: 'Data',
            partialMetrics: [
              { metric: 'bits_data_in', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
              { metric: 'bits_data_out', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
            ],
          },
          {
            label: 'Errors',
            partialMetrics: [
              { metric: 'error_in', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
              { metric: 'error_out', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
            ],
          },
          {
            label: 'Discards',
            partialMetrics: [
              { metric: 'discards_in', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
              { metric: 'discards_out', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
            ],
          },
          {
            label: 'CPU',
            partialMetrics: [
              { metric: 'cpu_system', type: CHART_TYPE.line, stacked: false },
            ],
            childSubsystem: 'cpu',
          },
          {
            label: 'Memory',
            partialMetrics: [
              { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false },
            ],
            childSubsystem: 'memory',
          },
        ],
      },
      totals: {},
      single: {},
      metrics: {
        bits_data_in: lanMetrics.bits_data_in,
        bits_data_out: lanMetrics.bits_data_out,
        data_in: lanMetrics.data_in,
        data_out: lanMetrics.data_out,
        //utilization_in: this.metrics.utilization_in,
        //utilization_out: this.metrics.utilization_out,
        unicast_pkts_in: lanMetrics.unicast_pkts_in,
        unicast_pkts_out: lanMetrics.unicast_pkts_out,
        error_in: lanMetrics.error_in,
        error_out: lanMetrics.error_out,
        discards_in: lanMetrics.discards_in,
        discards_out: lanMetrics.discards_out,
        cpu_system: lanMetrics.cpu_system,
        memory_used_percent: lanMetrics.memory_used_percent
      },
      configuration: {
        ip_address: {
          label: 'IP',
        },
        sysLocation: {
          label: 'Location',
        },
        model: {
          label: 'Model',
        },
        version: {
          label: 'OS Version',
          detection: true
        },
        up_time: {
          label: 'Days up',
        },
        serial: {
          label: 'Serial',
        },
        total_ports: {
          label: 'Total ports',
          detection: true
        },
        isl_ports: {
          label: 'ISL ports',
          detection: true
        },
        unused_ports: {
          label: 'Unused ports',
          detection: true
        },
      }
    },
    physical: {
      label: "LAN Port",
      aliases: true,
      configuration: {
        alias: {
          label: 'Alias',
        },
        speed: {
          label: 'Speed',
          ...metricTypes.network_speed,
          decimal: 0,
          detection: true
        },
        working_state: {
          label: 'State',
        },
        operational_status: {
          label: 'Operational status',
        },
        admin_status: {
          label: 'Admin status',
        },
        vlan_id_list: {
          label: 'VLAN IDs',
          type: 'string',
          detection: true
        },
        vlan_name_list: {
          label: 'VLAN names',
        },
        description: {
          label: 'Description',
        },
        mac_address: {
          label: 'MAC addresses',
        },
        sfp_model: {
          label: 'SFP model',
        },
        isl: {
          label: 'ISL',
        },
      },
      totals: {
        data:   canonicalPortDataTotals({ utilization: true, sfp: true }),
        packet: canonicalPortPacketTotals(),
      },
      single: {
        bits_data: lanTabs.single.data.bits_data,
        data: lanTabs.single.data.data,
        utilization: lanTabs.single.data.utilization,
        packet: lanTabs.single.packet.packet,
        error: lanTabs.single.packet.error,
        discards: lanTabs.single.packet.discards,
        sfp_power: lanTabs.single.sfp_power.sfp_power,
      },
      excluded: {
        alerting: ['sfp_power_in', 'sfp_power_out']
      }
    },
    vlan: {
      label: "VLAN Port",
      aliases: true,
      configuration: {
        alias: {
          label: 'Alias',
        },
        speed: {
          label: 'Speed',
          ...metricTypes.network_speed,
          decimal: 0,
          detection: true
        },
        working_state: {
          label: 'State',
        },
        operational_status: {
          label: 'Operational status',
        },
        admin_status: {
          label: 'Admin status',
        },
        vlan_id_list: {
          label: 'VLAN IDs',
          type: 'string',
          detection: true
        },
        vlan_name_list: {
          label: 'VLAN names',
        },
        description: {
          label: 'Description',
        },
        mac_address: {
          label: 'MAC addresses',
        },
        isl: {
          label: 'ISL',
        },
      },
      totals: lanTrafficTotals({ utilization: true, packets: true, errors: true, discards: true }),
      single: {
        bits_data: lanTabs.single.data.bits_data,
        data: lanTabs.single.data.data,
        utilization: lanTabs.single.data.utilization,
        packet: lanTabs.single.packet.packet,
        error: lanTabs.single.packet.error,
        discards: lanTabs.single.packet.discards,
      },
    },
    vlancfg: {
      label: "VLAN configuration",
      configuration: {
        index: {
          label: 'Index',
        },
        unrouted_interface: {
          label: 'Unrouted interface',
        },
        unrouted_ifalias: {
          label: 'Description',
        },
        unrouted_cfgalias: {
          label: 'Alias',
        },
        routed_interface: {
          label: 'Routed interface',
        },
        routed_ifalias: {
          label: 'Description',
        },
        routed_cfgalias: {
          label: 'Alias',
        },
      },
      totals: {},
      single: {},
    },
    stackcfg: {
      label: "STACK configuration",
      configuration: {
        role: {
          label: 'Role',
        },
        state: {
          label: 'State',
        },
        serial_number: {
          label: 'Serial Number',
        },
        model_number: {
          label: 'Model',
        },
        stackport1: {
          label: 'Stack Port 1',
        },
        stackport1_status: {
          label: 'Stack Port 1 status',
        },
        stackport2: {
          label: 'Stack Port 2',
        },
        stackport2_status: {
          label: 'Stack port 2 status',
        },
      },
      totals: {},
      single: {},
    },
    fexcfg: {
      label: "FEX configuration",
      configuration: {
        fex_serial: {
          label: 'Serial',
        },
        fex_model: {
          label: 'Model',
        },
        fex_connection: {
          label: 'Connection',
        },
      },
      totals: {},
      single: {},
    },
    vsscfg: {
      label: "VSS configuration",
      configuration: {
        vss_role: {
          label: 'Role',
        },
        vss_serial_number: {
          label: 'Serial Number',
        },
        vss_uptime: {
          label: 'Days up',
        },
        vss_vsl: {
          label: 'VSL',
        },
        vss_vsl_status: {
          label: 'VSL status',
        },
      },
      totals: {},
      single: {},
    },
    cpu: {
      label: "CPU",
      totals: {},
      single: {},
      metrics: {
        cpu_system: lanMetrics.cpu_system,
      },
    },
    memory: {
      label: "Memory",
      totals: {},
      single: {},
      metrics: {
        memory_used_percent: lanMetrics.memory_used_percent
      },
    },
    portchannel: {
      label: "Port channel",
      aliases: true,
      customLinks: true,
      configuration: {
        port_channel_members: {
          label: 'Members',
        },
        alias: {
          label: 'Alias',
        },
        speed: {
          label: 'Speed',
          ...metricTypes.network_speed,
          decimal: 0,
          detection: true
        },
        working_state: {
          label: 'State',
        },
        operational_status: {
          label: 'Operational status',
        },
        admin_status: {
          label: 'Admin status',
        },
        vlan_id_list: {
          label: 'VLAN IDs',
          type: 'string',
          detection: true
        },
        vlan_name_list: {
          label: 'VLAN names',
        },
        description: {
          label: 'Description',
        },
        mac_address: {
          label: 'MAC addresses',
        },
        isl: {
          label: 'ISL',
        },
      },
      totals: lanTrafficTotals({ utilization: true, packets: true, errors: true, discards: true }),
      single: {
        bits_data: lanTabs.single.data.bits_data,
        data: lanTabs.single.data.data,
        utilization: lanTabs.single.data.utilization,
        packet: lanTabs.single.packet.packet,
        error: lanTabs.single.packet.error,
        discards: lanTabs.single.packet.discards,
      },
    },
  },
};
