import { IStorageSubsystem, ITechnologyHwType } from "../../Classes";
import { metricTypes } from "../../Definitions";
import { defaultTopologies, defaultOverview } from './common/shared';
import { lanMetrics } from './common/metrics';
import { canonicalPortDataTotals, canonicalPortPacketTotals, lanTrafficTotals } from './common/helpers';
import { lanTabs } from './common/tabs';

export const lanothers: ITechnologyHwType<IStorageSubsystem> = {
  label: 'LAN Others',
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
      overview: defaultOverview,
      totals: {},
      single: {},
      metrics: {
        bits_data_in: lanMetrics.bits_data_in,
        bits_data_out: lanMetrics.bits_data_out,
        data_in: lanMetrics.data_in,
        data_out: lanMetrics.data_out,
        utilization_in: lanMetrics.utilization_in,
        utilization_out: lanMetrics.utilization_out,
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
        isl: {
          label: 'ISL',
        },
      },
      totals: {
        data:   canonicalPortDataTotals({ utilization: true }),
        packet: canonicalPortPacketTotals(),
      },
      single: {
        bits_data: lanTabs.single.data.bits_data,
        data: lanTabs.single.data.data,
        utilization: lanTabs.single.data.utilization,
        packet: lanTabs.single.packet.packet,
        error: lanTabs.single.packet.error,
        discards: lanTabs.single.packet.discards,
      },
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
