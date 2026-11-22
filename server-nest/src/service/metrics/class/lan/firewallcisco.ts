import { CHART_TYPE } from "@const/pageResponse.constants";
import { IStorageSubsystem, ITechnologyHwType } from "../../Classes";
import { metricTypes } from "../../Definitions";
import { Color } from "@const/color.constants";
import { lanMetrics } from './common/metrics';
import { canonicalPortDataTotals, canonicalPortPacketTotals, canonicalPortSingle, lanTrafficTotals } from './common/helpers';

export const firewallcisco: ITechnologyHwType<IStorageSubsystem> = {
  label: 'Cisco Firewall',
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
            'System': { keys: ['model', 'version', 'serial', 'up_time', 'hw_platform', 'sw_platform'] },
            'Network': { keys: ['ip_address'] },
          },
          healthStatus: true,
        },
        performanceTable: {
          subsystem: 'physical',
          metrics: ['bits_data_in', 'bits_data_out', 'utilization_in', 'utilization_out', 'error_in', 'error_out'],
        },
        // Summary order: Data · hw-specific · CPU · Memory
        graphs: [
          {
            label: 'Interface Data [b]',
            partialMetrics: [
              { metric: 'bits_data_in',  type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.throughput.in },
              { metric: 'bits_data_out', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.fortinet.throughput.out },
            ],
            childSubsystem: 'physical',
            skipNull: true,
          },
          {
            label: 'Active Connections',
            partialMetrics: [{ metric: 'active_connections', type: CHART_TYPE.line, stacked: false, color: Color.fortinet.sessions }],
            childSubsystem: 'firewall',
          },
          {
            label: 'Connection Rate',
            partialMetrics: [{ metric: 'connection_rate', type: CHART_TYPE.line, stacked: false, color: Color.metric.write }],
            childSubsystem: 'firewall',
          },
          {
            label: 'CPU',
            partialMetrics: [{ metric: 'cpu_usage', type: CHART_TYPE.line, stacked: false, color: Color.fortinet.cpu.usage }],
            childSubsystem: 'cpu',
          },
          {
            label: 'Memory',
            partialMetrics: [{ metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false, color: Color.fortinet.memory.usedPercent }],
            childSubsystem: 'memory',
          },
        ],
      },
      totals: {},
      single: {},
      metrics: {
        bits_data_in:        lanMetrics.bits_data_in,
        bits_data_out:       lanMetrics.bits_data_out,
        data_in:             lanMetrics.data_in,
        data_out:            lanMetrics.data_out,
        unicast_pkts_in:     lanMetrics.unicast_pkts_in,
        unicast_pkts_out:    lanMetrics.unicast_pkts_out,
        error_in:            lanMetrics.error_in,
        error_out:           lanMetrics.error_out,
        discards_in:         lanMetrics.discards_in,
        discards_out:        lanMetrics.discards_out,
        cpu_usage:           lanMetrics.cpu_usage,
        memory_used_percent: lanMetrics.memory_used_percent,
        ssl_users:           lanMetrics.ssl_users,
        ssl_tunnels:         lanMetrics.ssl_tunnels,
      },
      configuration: {
        ip_address: { label: 'IP', detection: true },
        sysLocation: { label: 'Location' },
        model: { label: 'Model' },
        version: { label: 'OS Version', detection: true },
        up_time: { label: 'Days up' },
        serial: { label: 'Serial' },
        hw_platform: { label: 'HW Platform' },
        sw_platform: { label: 'SW Platform' },
      },
    },
    physical: {
      label: 'Interface',
      aliases: true,
      configuration: {
        alias: { label: 'Alias' },
        speed: { label: 'Speed', ...metricTypes.network_speed, decimal: 0, detection: true },
        working_state: { label: 'State', detection: true },
        operational_status: { label: 'Operational status' },
        admin_status: { label: 'Admin status', detection: true },
        description: { label: 'Description' },
      },
      totals: {
        data: canonicalPortDataTotals({ utilization: true }),
        packet: canonicalPortPacketTotals(),
      },
      single: {
        ...canonicalPortSingle(),
      },
    },
    portchannel: {
      label: 'Port Channel',
      aliases: true,
      configuration: {
        alias: { label: 'Alias' },
        speed: { label: 'Speed', ...metricTypes.network_speed, decimal: 0, detection: true },
        working_state: { label: 'State', detection: true },
        operational_status: { label: 'Operational status', detection: true },
        admin_status: { label: 'Admin status', detection: true },
        description: { label: 'Description' },
      },
      totals: lanTrafficTotals({ utilization: true, packets: true, errors: true, discards: true }),
      single: {
        ...canonicalPortSingle(),
      },
    },
    ha_port: {
      label: 'HA Interface',
      aliases: true,
      configuration: {
        alias: { label: 'Alias' },
        speed: { label: 'Speed', ...metricTypes.network_speed, decimal: 0, detection: true },
        working_state: { label: 'State', detection: true },
        operational_status: { label: 'Operational status', detection: true },
        admin_status: { label: 'Admin status', detection: true },
      },
      totals: {
        data: canonicalPortDataTotals({ utilization: true }),
        packet: canonicalPortPacketTotals(),
      },
      single: {
        ...canonicalPortSingle(),
      },
    },
    vlan: {
      label: 'VLAN Interface',
      aliases: true,
      configuration: {
        alias: { label: 'Alias' },
        speed: { label: 'Speed', ...metricTypes.network_speed, decimal: 0, detection: true },
        working_state: { label: 'State', detection: true },
        operational_status: { label: 'Operational status', detection: true },
        admin_status: { label: 'Admin status', detection: true },
        description: { label: 'Description', detection: true },
      },
      totals: lanTrafficTotals({ packets: true, errors: true, discards: true }),
      single: {
        ...canonicalPortSingle(),
      },
    },
    cpu: {
      label: 'CPU',
      totals: {},
      single: {},
      metrics: { cpu_usage: lanMetrics.cpu_usage },
    },
    memory: {
      label: 'Memory',
      totals: {},
      single: {},
      metrics: { memory_used_percent: lanMetrics.memory_used_percent },
    },
    firewall: {
      label: 'Firewall Engine',
      totals: {
        connections: {
          label: 'Connections',
          tabs: {
            active_connections: {
              label: 'Active Connections',
              metrics: [{ ...lanMetrics.active_connections, type: CHART_TYPE.line, stacked: false, order: 0 }],
            },
            connection_rate: {
              label: 'Connection Rate',
              metrics: [{ ...lanMetrics.connection_rate, type: CHART_TYPE.line, stacked: false, order: 0 }],
            },
            max_connections: {
              label: 'Max Connections',
              metrics: [{ ...lanMetrics.max_connections, type: CHART_TYPE.line, stacked: false, order: 0 }],
            },
            nat_translations: {
              label: 'NAT Translations',
              metrics: [{ ...lanMetrics.nat_translations, type: CHART_TYPE.line, stacked: false, order: 0 }],
            },
          },
        },
        drops: {
          label: 'Drops',
          tabs: {
            packets_dropped: {
              label: 'Packets Dropped',
              metrics: [{ ...lanMetrics.packets_dropped, type: CHART_TYPE.line, stacked: false, order: 0 }],
            },
            firewall_drops: {
              label: 'Firewall Drops',
              metrics: [{ ...lanMetrics.firewall_drops, type: CHART_TYPE.line, stacked: false, order: 0 }],
            },
          },
        },
      },
      single: {
        connections: {
          label: 'Connections',
          metrics: [
            { ...lanMetrics.active_connections, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
            { ...lanMetrics.connection_rate, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
          ],
        },
        drops: {
          label: 'Drops',
          metrics: [
            { ...lanMetrics.packets_dropped, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
            { ...lanMetrics.firewall_drops, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
          ],
        },
      },
      metrics: {
        active_connections: lanMetrics.active_connections,
        connection_rate: lanMetrics.connection_rate,
        max_connections: lanMetrics.max_connections,
        packets_dropped: lanMetrics.packets_dropped,
        firewall_drops: lanMetrics.firewall_drops,
        nat_translations: lanMetrics.nat_translations,
      },
    },
    vpn: {
      label: 'VPN',
      totals: {
        tunnels: {
          label: 'Tunnels & Sessions',
          tabs: {
            ipsec_tunnels: {
              label: 'IPsec Tunnels',
              metrics: [{ ...lanMetrics.ipsec_tunnels, type: CHART_TYPE.line, stacked: false, order: 0 }],
            },
            ike_active_tunnels: {
              label: 'IKE Tunnels',
              metrics: [{ ...lanMetrics.ike_active_tunnels, type: CHART_TYPE.line, stacked: false, order: 0 }],
            },
            vpn_sessions: {
              label: 'VPN Sessions',
              metrics: [{ ...lanMetrics.vpn_sessions, type: CHART_TYPE.line, stacked: false, order: 0 }],
            },
          },
        },
        traffic: {
          label: 'Traffic',
          tabs: {
            ipsec_rx_bits: {
              label: 'IPsec RX',
              metrics: [{ ...lanMetrics.ipsec_rx_bits, type: CHART_TYPE.area, stacked: true, order: 0 }],
            },
            ipsec_tx_bits: {
              label: 'IPsec TX',
              metrics: [{ ...lanMetrics.ipsec_tx_bits, type: CHART_TYPE.area, stacked: true, order: 0 }],
            },
            ike_rx_bits: {
              label: 'IKE RX',
              metrics: [{ ...lanMetrics.ike_rx_bits, type: CHART_TYPE.area, stacked: true, order: 0 }],
            },
            ike_tx_bits: {
              label: 'IKE TX',
              metrics: [{ ...lanMetrics.ike_tx_bits, type: CHART_TYPE.area, stacked: true, order: 0 }],
            },
          },
        },
      },
      single: {
        tunnels: {
          label: 'Tunnels & Sessions',
          metrics: [
            { ...lanMetrics.ipsec_tunnels,      type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
            { ...lanMetrics.ike_active_tunnels, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
            { ...lanMetrics.vpn_sessions,       type: CHART_TYPE.line, stacked: false, order: 2 },
          ],
        },
        ipsec_traffic: {
          label: 'IPsec Traffic',
          metrics: [
            { ...lanMetrics.ipsec_rx_bits, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
            { ...lanMetrics.ipsec_tx_bits, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
          ],
        },
        ike_traffic: {
          label: 'IKE Traffic',
          metrics: [
            { ...lanMetrics.ike_rx_bits, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
            { ...lanMetrics.ike_tx_bits, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
          ],
        },
      },
      metrics: {
        ipsec_tunnels:      lanMetrics.ipsec_tunnels,
        ike_active_tunnels: lanMetrics.ike_active_tunnels,
        vpn_sessions:       lanMetrics.vpn_sessions,
        ipsec_rx_bits:      lanMetrics.ipsec_rx_bits,
        ipsec_tx_bits:      lanMetrics.ipsec_tx_bits,
        ike_rx_bits:        lanMetrics.ike_rx_bits,
        ike_tx_bits:        lanMetrics.ike_tx_bits,
      },
    },
    ha: {
      label: 'HA',
      totals: {},
      single: {
        ha_role: {
          label: 'HA Active Role',
          metrics: [
            { ...lanMetrics.ha_role_active, type: CHART_TYPE.line, stacked: false, order: 0 },
          ],
        },
      },
      metrics: {
        ha_role_active: lanMetrics.ha_role_active,
      },
    },
    nat: {
      label: 'NAT',
      totals: {},
      single: {
        translations: {
          label: 'NAT Translations',
          metrics: [
            { ...lanMetrics.nat_translations,      type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
            { ...lanMetrics.nat_translation_misses, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
          ],
        },
      },
      metrics: {
        nat_translations:       lanMetrics.nat_translations,
        nat_translation_misses: lanMetrics.nat_translation_misses,
      },
    },
    inspection: {
      label: 'Security Inspection',
      totals: {},
      single: {
        threats: {
          label: 'Threats',
          metrics: [
            { ...lanMetrics.virus_events_total, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.security.virus },
            { ...lanMetrics.ips_events_total,   type: CHART_TYPE.line, stacked: false, order: 1, color: Color.fortinet.security.ips },
          ],
        },
        url_filter: {
          label: 'URL Filtering',
          metrics: [
            { ...lanMetrics.url_filter_requests, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
            { ...lanMetrics.url_filter_blocked,  type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
          ],
        },
        auth: {
          label: 'Authentication',
          metrics: [
            { ...lanMetrics.auth_requests, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
            { ...lanMetrics.auth_failures, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
          ],
        },
      },
      metrics: {
        virus_events_total:  lanMetrics.virus_events_total,
        ips_events_total:    lanMetrics.ips_events_total,
        url_filter_requests: lanMetrics.url_filter_requests,
        url_filter_blocked:  lanMetrics.url_filter_blocked,
        auth_requests:       lanMetrics.auth_requests,
        auth_failures:       lanMetrics.auth_failures,
      },
    },
    bgp: {
      label: 'BGP',
      aliases: true,
      totals: {},
      single: {
        state: {
          label: 'Peer State',
          metrics: [
            { ...lanMetrics.bgp_peer_up,     type: CHART_TYPE.line, stacked: false, order: 0 },
            { ...lanMetrics.bgp_established_time, type: CHART_TYPE.line, stacked: false, order: 1 },
          ],
        },
        updates: {
          label: 'BGP Updates',
          metrics: [
            { ...lanMetrics.bgp_updates_in,  type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
            { ...lanMetrics.bgp_updates_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
          ],
        },
      },
      metrics: {
        bgp_peer_up:          lanMetrics.bgp_peer_up,
        bgp_updates_in:       lanMetrics.bgp_updates_in,
        bgp_updates_out:      lanMetrics.bgp_updates_out,
        bgp_established_time: lanMetrics.bgp_established_time,
      },
      configuration: {
        alias: { label: 'Peer IP' },
      },
    },
    qos: {
      label: 'QoS',
      aliases: true,
      totals: {},
      single: {
        bytes: {
          label: 'Class Throughput',
          metrics: [
            { ...lanMetrics.qos_class_in_bytes,  type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
            { ...lanMetrics.qos_class_out_bytes, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
          ],
        },
        drops: {
          label: 'Class Drops',
          metrics: [
            { ...lanMetrics.qos_class_drops, type: CHART_TYPE.line, stacked: false, order: 0 },
          ],
        },
      },
      metrics: {
        qos_class_in_bytes:  lanMetrics.qos_class_in_bytes,
        qos_class_out_bytes: lanMetrics.qos_class_out_bytes,
        qos_class_drops:     lanMetrics.qos_class_drops,
      },
      configuration: {
        alias: { label: 'Class Name' },
      },
    },
  },
};
