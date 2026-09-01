import { CHART_TYPE } from "@xormon/common/constants/pageResponse.constants";
import { SHORTCUT, UNIT } from "@xormon/common/constants/subsystemMetricsResponse.constants";
import { IMetrics, IOverviewDefinition, IStorageSubsystem, ITabsDefinitions, ITechnology, ITopologyDefinition } from "../Classes";
import { MetricGranularity } from "@xormon/common/constants/metricGranularity.constants";
import { metricTypes } from "../Definitions";
import { Color } from "@const/color.constants";
import { MenuLink } from "@xormon/common/menuResponse.dto";

const defaultOverview: IOverviewDefinition = {
  sections: {
    configuration: {
      'System': { keys: ['model', 'version', 'serial', 'up_time'] },
      'Network': { keys: ['ip_address'] },
      'Ports': { keys: ['total_ports', 'isl_ports', 'unused_ports'] },
    },
    healthStatus: true,
  },
  simpleGraphs: [
    { metric: 'bits_data_in', label: 'Data In' },
    { metric: 'bits_data_out', label: 'Data Out' },
    { metric: 'error_in', label: 'Errors In' },
    { metric: 'error_out', label: 'Errors Out' },
    { metric: 'discards_in', label: 'Discards In' },
    { metric: 'discards_out', label: 'Discards Out' },
  ],
  performanceTable: {
    subsystem: 'physical',
    metrics: ['bits_data_in', 'bits_data_out', 'utilization_in', 'utilization_out', 'error_in', 'error_out', 'discards_in', 'discards_out'],
  }
};

export class Lan {
  static label: string = "LAN";
  static order: number = 4;
  static defaultGranularity = MetricGranularity.FIVE_MINUTES;

  static metrics: IMetrics = {
    bits_data_in: {
      ...metricTypes.throughput_lan,
      metric: 'bits_data_in',
      label: 'Data in',
      longLabel: 'Data in bits',
      customGroupLabel: 'Data in [b]',
    },
    bits_data_out: {
      ...metricTypes.throughput_lan,
      metric: 'bits_data_out',
      label: 'Data out',
      longLabel: 'Data out bits',
      customGroupLabel: 'Data out [b]',
    },
    data_in: {
      ...metricTypes.throughput,
      metric: 'data_in',
      label: 'Data in',
      longLabel: 'Data in bytes',
      customGroupLabel: 'Data in [B]',
    },
    data_out: {
      ...metricTypes.throughput,
      metric: 'data_out',
      label: 'Data out',
      longLabel: 'Data out bytes',
      customGroupLabel: 'Data out [B]',
    },
    utilization_in: {
      ...metricTypes.utilization,
      metric: 'utilization_in',
      label: 'Data in',
      longLabel: 'Data in utilization',
      customGroupLabel: 'Data in [%]',
    },
    utilization_out: {
      ...metricTypes.utilization,
      metric: 'utilization_out',
      label: 'Data out',
      longLabel: 'Data out utilization',
      customGroupLabel: 'Data out [%]',
    },
    unicast_pkts_in: {
      ...metricTypes.packets_per_second,
      metric: 'unicast_pkts_in',
      label: 'Unicast pkts in',
    },
    unicast_pkts_out: {
      ...metricTypes.packets_per_second,
      metric: 'unicast_pkts_out',
      label: 'Unicast pkts out',
    },
    error_in: {
      ...metricTypes.errors_per_second,
      metric: 'error_in',
      label: 'Errors in',
    },
    error_out: {
      ...metricTypes.errors_per_second,
      metric: 'error_out',
      label: 'Errors out',
    },
    discards_in: {
      ...metricTypes.packets_per_second,
      metric: 'discards_in',
      label: 'Discards in',
    },
    discards_out: {
      ...metricTypes.packets_per_second,
      metric: 'discards_out',
      label: 'Discards out',
    },
    multicast_pkts_in: {
      ...metricTypes.packets_per_second,
      metric: 'multicast_pkts_in',
      label: 'Multicast pkts in',
    },
    multicast_pkts_out: {
      ...metricTypes.packets_per_second,
      metric: 'multicast_pkts_out',
      label: 'Multicast pkts out',
    },
    broadcast_pkts_in: {
      ...metricTypes.packets_per_second,
      metric: 'broadcast_pkts_in',
      label: 'Broadcast pkts in',
    },
    broadcast_pkts_out: {
      ...metricTypes.packets_per_second,
      metric: 'broadcast_pkts_out',
      label: 'Broadcast pkts out',
    },
    power_usage: {
      ...metricTypes.power,
      metric: 'power_usage',
      label: 'PoE Power',
    },
    crc_errors: {
      ...metricTypes.errors_per_second,
      metric: 'crc_errors',
      label: 'CRC errors',
      unit: UNIT.crc_errors,
      shortcut: SHORTCUT.crc_errors,
      defaultPrecision: 2,
    },
    sfp_power_out: {
      ...metricTypes.sfp_power,
      metric: 'sfp_power_out',
      label: 'SFP Power out',
    },
    sfp_power_in: {
      ...metricTypes.sfp_power,
      metric: 'sfp_power_in',
      label: 'SFP Power in',
    },
    cpu_system: {
      ...metricTypes.percent,
      metric: 'cpu_system',
      label: 'CPU System',
    },
    memory_used_percent: {
      ...metricTypes.percent,
      metric: 'memory_used_percent',
      label: 'Memory Usage',
    },
    active_connections: {
      ...metricTypes.session,
      metric: 'active_connections',
      label: 'Active Connections',
    },
    connection_rate: {
      ...metricTypes.packets_per_second,
      metric: 'connection_rate',
      label: 'Connection Rate',
    },
    max_connections: {
      ...metricTypes.session,
      metric: 'max_connections',
      label: 'Max Connections',
    },
    packets_dropped: {
      ...metricTypes.packets_per_second,
      metric: 'packets_dropped',
      label: 'Packets Dropped',
    },
    firewall_drops: {
      ...metricTypes.packets_per_second,
      metric: 'firewall_drops',
      label: 'Firewall Drops',
    },
    nat_translations: {
      ...metricTypes.session,
      metric: 'nat_translations',
      label: 'NAT Translations',
    },
    ipsec_tunnels: {
      ...metricTypes.session,
      metric: 'ipsec_tunnels',
      label: 'IPsec Tunnels',
    },
    vpn_sessions: {
      ...metricTypes.session,
      metric: 'vpn_sessions',
      label: 'VPN Sessions',
    },
    vpn_traffic_in: {
      ...metricTypes.throughput,
      metric: 'vpn_traffic_in',
      label: 'VPN Traffic In',
    },
    vpn_traffic_out: {
      ...metricTypes.throughput,
      metric: 'vpn_traffic_out',
      label: 'VPN Traffic Out',
    },
    // ------------- FortiGate-specific metrics ------------- //
    cpu_usage: {
      ...metricTypes.percent,
      metric: 'cpu_usage',
      label: 'CPU Usage',
    },
    sessions_total: {
      ...metricTypes.session,
      metric: 'sessions_total',
      label: 'Sessions',
    },
    ipv4_sessions_total: {
      ...metricTypes.session,
      metric: 'ipv4_sessions_total',
      label: 'Sessions IPv4',
    },
    ipv6_sessions_total: {
      ...metricTypes.session,
      metric: 'ipv6_sessions_total',
      label: 'Sessions IPv6',
    },
    sessions_used_percent: {
      ...metricTypes.percent,
      metric: 'sessions_used_percent',
      label: 'Sessions Used [%]',
    },
    setup_rate: {
      ...metricTypes.session,
      metric: 'setup_rate',
      label: 'Session Setup Rate',
    },
    setup_ratio: {
      ...metricTypes.session,
      metric: 'setup_ratio',
      label: 'Session Setup Rate',
    },
    ssl_users: {
      ...metricTypes.session,
      metric: 'ssl_users',
      label: 'SSL VPN Users',
    },
    ssl_tunnels: {
      ...metricTypes.session,
      metric: 'ssl_tunnels',
      label: 'SSL VPN Tunnels',
    },
    ssl_connections: {
      ...metricTypes.session,
      metric: 'ssl_connections',
      label: 'SSL VPN Connections',
    },
    sensor_temperature: {
      ...metricTypes.temperature,
      metric: 'sensor_temperature',
      label: 'Max Sensor Temp',
    },
    sensor_alarms_total: {
      ...metricTypes.load,
      metric: 'sensor_alarms_total',
      label: 'Sensor Alarms',
      unitLabel: 'alarms',
    },
    temperature: {
      ...metricTypes.temperature,
      metric: 'temperature',
      label: 'Temperature',
    },
    fan_speed: {
      ...metricTypes.rpm,
      metric: 'fan_speed',
      label: 'Fan RPM',
    },
    voltage: {
      ...metricTypes.voltage,
      metric: 'voltage',
      label: 'Voltage',
    },
    cpu_user: {
      ...metricTypes.percent,
      metric: 'cpu_user',
      label: 'CPU User',
    },
    cpu_idle: {
      ...metricTypes.percent,
      metric: 'cpu_idle',
      label: 'CPU Idle',
    },
    cpu_wait: {
      ...metricTypes.percent,
      metric: 'cpu_wait',
      label: 'CPU I/O Wait',
    },
    memory_used: {
      ...metricTypes.memory,
      metric: 'memory_used',
      label: 'Memory Used',
    },
    memory_free: {
      ...metricTypes.memory,
      metric: 'memory_free',
      label: 'Memory Free',
    },
    memory_freeable: {
      ...metricTypes.memory,
      metric: 'memory_freeable',
      label: 'Memory Cached',
    },
    pkts_in: {
      ...metricTypes.packets_per_second,
      metric: 'pkts_in',
      label: 'Packets In',
    },
    pkts_out: {
      ...metricTypes.packets_per_second,
      metric: 'pkts_out',
      label: 'Packets Out',
    },
    speed_bps: {
      ...metricTypes.throughput_lan,
      metric: 'speed_bps',
      label: 'Link Speed',
    },
    ipsec_tx_bits: {
      ...metricTypes.throughput_lan,
      metric: 'ipsec_tx_bits',
      label: 'IPsec TX',
    },
    ipsec_rx_bits: {
      ...metricTypes.throughput_lan,
      metric: 'ipsec_rx_bits',
      label: 'IPsec RX',
    },
    resp_t: {
      ...metricTypes.latency,
      metric: 'resp_t',
      label: 'Latency',
      longLabel: 'SD-WAN Latency',
      customGroupLabel: 'SD-WAN Latency',
      color: Color.fortinet.sla.latency,
    },
    latency_jitter: {
      ...metricTypes.latency,
      metric: 'latency_jitter',
      label: 'Jitter',
      longLabel: 'SD-WAN Jitter',
      customGroupLabel: 'SD-WAN Jitter',
      color: Color.fortinet.sla.jitter,
    },
    packet_loss: {
      ...metricTypes.percent,
      metric: 'packet_loss',
      label: 'Packet Loss',
      longLabel: 'SD-WAN Packet Loss',
      customGroupLabel: 'SD-WAN Packet Loss',
      color: Color.fortinet.sla.packetLoss,
    },
    network_usage: {
      ...metricTypes.percent,
      metric: 'network_usage',
      label: 'Network Usage',
    },
    packet_rate: {
      ...metricTypes.packets_per_second,
      metric: 'packet_rate',
      label: 'Packet Rate',
    },
    data_rate: {
      ...metricTypes.throughput,
      metric: 'data_rate',
      label: 'Data Rate',
    },
    virus_events_total: {
      ...metricTypes.load,
      metric: 'virus_events_total',
      label: 'Virus Events',
      unitLabel: 'events',
      color: Color.fortinet.security.virus,
    },
    ips_events_total: {
      ...metricTypes.load,
      metric: 'ips_events_total',
      label: 'IPS Events',
      unitLabel: 'events',
      color: Color.fortinet.security.ips,
    },
    radio_data_in: {
      ...metricTypes.throughput_lan,
      metric: 'radio_data_in',
      label: 'Radio Data In',
    },
    radio_data_out: {
      ...metricTypes.throughput_lan,
      metric: 'radio_data_out',
      label: 'Radio Data Out',
    },
    radio_retries_out: {
      ...metricTypes.errors_per_second,
      metric: 'radio_retries_out',
      label: 'Radio TX Retries',
      color: Color.fortinet.radio.retries,
    },
    radio_discards_out: {
      ...metricTypes.errors_per_second,
      metric: 'radio_discards_out',
      label: 'Radio TX Discards',
      color: Color.fortinet.radio.discards,
    },
    ike_active_tunnels: {
      ...metricTypes.session,
      metric: 'ike_active_tunnels',
      label: 'IKE Active Tunnels',
    },
    ike_rx_bits: {
      ...metricTypes.throughput,
      metric: 'ike_rx_bits',
      label: 'IKE RX',
      color: Color.metric.read,
    },
    ike_tx_bits: {
      ...metricTypes.throughput,
      metric: 'ike_tx_bits',
      label: 'IKE TX',
      color: Color.metric.write,
    },
    nat_translation_misses: {
      ...metricTypes.errors_per_second,
      metric: 'nat_translation_misses',
      label: 'NAT Translation Misses',
    },
    ha_role_active: {
      ...metricTypes.load,
      metric: 'ha_role_active',
      label: 'HA Active Role',
      unitLabel: '',
    },
    url_filter_requests: {
      ...metricTypes.load,
      metric: 'url_filter_requests',
      label: 'URL Filter Requests',
      unitLabel: 'req/s',
    },
    url_filter_blocked: {
      ...metricTypes.load,
      metric: 'url_filter_blocked',
      label: 'URL Filter Blocked',
      unitLabel: 'req/s',
      color: Color.fortinet.security.ips,
    },
    auth_requests: {
      ...metricTypes.load,
      metric: 'auth_requests',
      label: 'Auth Requests',
      unitLabel: 'req/s',
    },
    auth_failures: {
      ...metricTypes.errors_per_second,
      metric: 'auth_failures',
      label: 'Auth Failures',
    },
    bgp_peer_up: {
      ...metricTypes.load,
      metric: 'bgp_peer_up',
      label: 'BGP Peer State',
      unitLabel: '',
    },
    bgp_updates_in: {
      ...metricTypes.packets_per_second,
      metric: 'bgp_updates_in',
      label: 'BGP Updates In',
      color: Color.metric.read,
    },
    bgp_updates_out: {
      ...metricTypes.packets_per_second,
      metric: 'bgp_updates_out',
      label: 'BGP Updates Out',
      color: Color.metric.write,
    },
    bgp_established_time: {
      ...metricTypes.load,
      metric: 'bgp_established_time',
      label: 'BGP Session Duration',
      unitLabel: 's',
    },
    qos_class_in_bytes: {
      ...metricTypes.throughput,
      metric: 'qos_class_in_bytes',
      label: 'QoS Class In',
      color: Color.metric.read,
    },
    qos_class_out_bytes: {
      ...metricTypes.throughput,
      metric: 'qos_class_out_bytes',
      label: 'QoS Class Out',
      color: Color.metric.write,
    },
    qos_class_drops: {
      ...metricTypes.errors_per_second,
      metric: 'qos_class_drops',
      label: 'QoS Class Drops',
    },
  };

  static tabs: ITabsDefinitions = {
    totals: {
      data: {
        bits_data_in: {
          label: 'Data In',
          metrics: [
            {
              ...this.metrics.bits_data_in,
              type: CHART_TYPE.area,
              stacked: true,
              order: 0,
            },
          ],
        },
        bits_data_out: {
          label: 'Data Out',
          metrics: [
            {
              ...this.metrics.bits_data_out,
              type: CHART_TYPE.area,
              stacked: true,
              order: 0,
            },
          ],
        },
        data_in: {
          label: 'Data In',
          metrics: [
            {
              ...this.metrics.data_in,
              type: CHART_TYPE.area,
              stacked: true,
              order: 0,
            },
          ],
        },
        data_out: {
          label: 'Data Out',
          metrics: [
            {
              ...this.metrics.data_out,
              type: CHART_TYPE.area,
              stacked: true,
              order: 0,
            },
          ],
        },
        utilization_in: {
          label: 'Data In %',
          metrics: [
            {
              ...this.metrics.utilization_in,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        utilization_out: {
          label: 'Data Out %',
          metrics: [
            {
              ...this.metrics.utilization_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        sfp_power_in: {
          label: 'SFP Power in',
          metrics: [
            {
              ...this.metrics.sfp_power_in,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        sfp_power_out: {
          label: 'SFP Power out',
          metrics: [
            {
              ...this.metrics.sfp_power_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
      },
      packet: {
        unicast_pkts_in: {
          label: 'Unicast pkts In',
          metrics: [
            {
              ...this.metrics.unicast_pkts_in,
              type: CHART_TYPE.area,
              stacked: true,
              order: 0,
            },
          ],
        },
        unicast_pkts_out: {
          label: 'Unicast pkts Out',
          metrics: [
            {
              ...this.metrics.unicast_pkts_out,
              type: CHART_TYPE.area,
              stacked: true,
              order: 0,
            },
          ],
        },
        error_in: {
          label: 'Errors In',
          metrics: [
            {
              ...this.metrics.error_in,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        error_out: {
          label: 'Errors Out',
          metrics: [
            {
              ...this.metrics.error_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        discards_in: {
          label: 'Discards In',
          metrics: [
            {
              ...this.metrics.discards_in,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        discards_out: {
          label: 'Discards Out',
          metrics: [
            {
              ...this.metrics.discards_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
      },
      cpumemory: {
        cpu_system: {
          label: 'CPU',
          metrics: [{
            ...this.metrics.cpu_system,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          }]
        },
        memory_used_percent: {
          label: 'Memory',
          metrics: [{
            ...this.metrics.memory_used_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          }]
        }
      },
    },
    single: {
      data: {
        bits_data: {
          label: 'Data [b]',
          metrics: [
            {
              ...this.metrics.bits_data_in,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.metric.read
            },
            {
              ...this.metrics.bits_data_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 1,
              color: Color.metric.write
            }
          ],
        },
        data: {
          label: 'Data [B]',
          metrics: [
            {
              ...this.metrics.data_in,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.metric.read
            },
            {
              ...this.metrics.data_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 1,
              color: Color.metric.write
            }
          ],
        },
        utilization: {
          label: 'Data [%]',
          metrics: [
            {
              ...this.metrics.utilization_in,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.metric.read
            },
            {
              ...this.metrics.utilization_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 1,
              color: Color.metric.write
            }
          ],
        },
      },
      packet: {
        packet: {
          label: 'Packet',
          metrics: [
            {
              ...this.metrics.unicast_pkts_in,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.metric.read
            },
            {
              ...this.metrics.unicast_pkts_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 1,
              color: Color.metric.write
            }
          ],
        },
        error: {
          label: 'Error',
          metrics: [
            {
              ...this.metrics.error_in,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.metric.read
            },
            {
              ...this.metrics.error_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 1,
              color: Color.metric.write
            }
          ],
        },
        discards: {
          label: 'Discards',
          metrics: [
            {
              ...this.metrics.discards_in,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.metric.read
            },
            {
              ...this.metrics.discards_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 1,
              color: Color.metric.write
            }
          ],
        },
      },
      sfp_power: {
        sfp_power: {
          label: 'SFP Power',
          metrics: [
            {
              ...this.metrics.sfp_power_in,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.metric.primary
            },
            {
              ...this.metrics.sfp_power_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.metric.secondary
            },
          ],
        }
      },
    },
  };

  static topology: ITopologyDefinition = {
    isRootLevel: true,
    menuItem: new MenuLink('LAN', 'lan/topology', 'topology')
  };

  /** Metrics stored on device after port rollup (LAN fleet Data/Packet). */
  private static deviceRollupMetrics() {
    return {
      bits_data_in:       this.metrics.bits_data_in,
      bits_data_out:      this.metrics.bits_data_out,
      data_in:            this.metrics.data_in,
      data_out:           this.metrics.data_out,
      unicast_pkts_in:    this.metrics.unicast_pkts_in,
      unicast_pkts_out:   this.metrics.unicast_pkts_out,
      error_in:           this.metrics.error_in,
      error_out:          this.metrics.error_out,
      discards_in:        this.metrics.discards_in,
      discards_out:       this.metrics.discards_out,
      // Device-level health from managed-switch/health (FortiSwitch only).
      cpu_usage:           this.metrics.cpu_usage,
      memory_used_percent: this.metrics.memory_used_percent,
      temperature:         this.metrics.temperature,
    };
  }

  /** FortiGate device rollup — interface/select has no discard counters. */
  private static fortigateDeviceRollupMetrics() {
    return {
      bits_data_in:     this.metrics.bits_data_in,
      bits_data_out:    this.metrics.bits_data_out,
      data_in:          this.metrics.data_in,
      data_out:         this.metrics.data_out,
      unicast_pkts_in:  this.metrics.unicast_pkts_in,
      unicast_pkts_out: this.metrics.unicast_pkts_out,
      error_in:         this.metrics.error_in,
      error_out:        this.metrics.error_out,
    };
  }

  /**
   * FortiGate device metrics hidden from custom group, alerting, and reporter.
   * Detail breakdowns belong on the device page only.
   */
  private static fortigateDeviceToolExcludedMetrics(): string[] {
    return [
      'cpu_user',
      'cpu_system',
      'cpu_idle',
      'cpu_wait',
      'memory_used',
      'memory_free',
      'memory_freeable',
      'sensor_temperature',
      'sensor_alarms_total',
    ];
  }

  /** Unicast / Multicast / Broadcast graphs grouped under the Packet tab. */
  private static canonicalPacketSubTabs(opts?: { unicastOnly?: boolean }) {
    const tabs = [
      {
        label: 'Unicast',
        tabId: 'unicast',
        metrics: [
          { ...this.metrics.unicast_pkts_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
          { ...this.metrics.unicast_pkts_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
        ],
      },
    ];
    if (!opts?.unicastOnly) {
      tabs.push(
        {
          label: 'Multicast',
          tabId: 'multicast',
          metrics: [
            { ...this.metrics.multicast_pkts_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
            { ...this.metrics.multicast_pkts_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
          ],
        },
        {
          label: 'Broadcast',
          tabId: 'broadcast',
          metrics: [
            { ...this.metrics.broadcast_pkts_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
            { ...this.metrics.broadcast_pkts_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
          ],
        },
      );
    }
    return tabs;
  }

  /** Summary overview graphs aggregated from child port items. */
  private static canonicalPortOverviewGraphs(childSubsystem: string | string[]) {
    const child = childSubsystem;
    return [
      {
        label: 'Data In',
        partialMetrics: [
          { metric: 'bits_data_in', type: CHART_TYPE.line, stacked: false, color: Color.fortinet.throughput.in },
        ],
        childSubsystem: child,
      },
      {
        label: 'Data Out',
        partialMetrics: [
          { metric: 'bits_data_out', type: CHART_TYPE.line, stacked: false, color: Color.fortinet.throughput.out },
        ],
        childSubsystem: child,
      },
      {
        label: 'Errors In',
        partialMetrics: [
          { metric: 'error_in', type: CHART_TYPE.line, stacked: false, color: Color.fortinet.throughput.in },
        ],
        childSubsystem: child,
      },
      {
        label: 'Errors Out',
        partialMetrics: [
          { metric: 'error_out', type: CHART_TYPE.line, stacked: false, color: Color.fortinet.throughput.out },
        ],
        childSubsystem: child,
      },
      {
        label: 'Discards In',
        partialMetrics: [
          { metric: 'discards_in', type: CHART_TYPE.line, stacked: false, color: Color.fortinet.throughput.in },
        ],
        childSubsystem: child,
      },
      {
        label: 'Discards Out',
        partialMetrics: [
          { metric: 'discards_out', type: CHART_TYPE.line, stacked: false, color: Color.fortinet.throughput.out },
        ],
        childSubsystem: child,
      },
    ];
  }

  /**
   * Shared fleet / per-device Data totals tab definitions.
   * `shortLabels` switches to distinct In/Out [b]/[B]/[%] titles so the bits
   * and bytes tabs don't both render as "Data In"/"Data Out".
   */
  private static canonicalPortDataTotals(opts?: { utilization?: boolean; sfp?: boolean; shortLabels?: boolean; }) {
    const tab = (key: keyof typeof Lan.tabs.totals.data, label: string) =>
      opts?.shortLabels ? { ...Lan.tabs.totals.data[key], label } : Lan.tabs.totals.data[key];
    const tabs: Record<string, typeof Lan.tabs.totals.data.bits_data_in> = {
      bits_data_in: tab('bits_data_in', 'In [b]'),
      bits_data_out: tab('bits_data_out', 'Out [b]'),
      data_in: tab('data_in', 'In [B]'),
      data_out: tab('data_out', 'Out [B]'),
    };
    if (opts?.utilization) {
      tabs.utilization_in = tab('utilization_in', 'In [%]');
      tabs.utilization_out = tab('utilization_out', 'Out [%]');
    }
    if (opts?.sfp) {
      tabs.sfp_power_in = Lan.tabs.totals.data.sfp_power_in;
      tabs.sfp_power_out = Lan.tabs.totals.data.sfp_power_out;
    }
    return { label: 'Data', tabs };
  }

  /** Shared fleet / per-device Packet totals tab definitions. */
  private static canonicalPortPacketTotals(opts?: { omitDiscards?: boolean }) {
    const tabs: Record<string, typeof Lan.tabs.totals.packet.unicast_pkts_in> = {
      unicast_pkts_in:  Lan.tabs.totals.packet.unicast_pkts_in,
      unicast_pkts_out: Lan.tabs.totals.packet.unicast_pkts_out,
      error_in:         Lan.tabs.totals.packet.error_in,
      error_out:        Lan.tabs.totals.packet.error_out,
    };
    if (!opts?.omitDiscards) {
      tabs.discards_in = Lan.tabs.totals.packet.discards_in;
      tabs.discards_out = Lan.tabs.totals.packet.discards_out;
    }
    return { label: 'Packet', tabs };
  }

  /** Per-port single tab set shared by lancisco / fortigate / fortiswitch. */
  private static canonicalPortSingle(opts?: { poe?: boolean; packetUnicastOnly?: boolean; omitDiscards?: boolean; flatPacket?: boolean; crc?: boolean }) {
    const packetTab = opts?.flatPacket
      ? {
          label: 'Packet',
          metrics: [
            { ...Lan.metrics.unicast_pkts_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
            { ...Lan.metrics.unicast_pkts_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
          ],
        }
      : {
          label: 'Packet',
          subTabs: Lan.canonicalPacketSubTabs({ unicastOnly: opts?.packetUnicastOnly }),
        };
    const single = {
      bits_data:   Lan.tabs.single.data.bits_data,
      data:        Lan.tabs.single.data.data,
      utilization: Lan.tabs.single.data.utilization,
      packet:      packetTab,
      error:       Lan.tabs.single.packet.error,
      ...(opts?.omitDiscards ? {} : { discards: Lan.tabs.single.packet.discards }),
      ...(opts?.poe ? {
        poe: {
          label: 'PoE Power',
          metrics: [
            { ...Lan.metrics.power_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.generic },
          ],
        },
      } : {}),
      ...(opts?.crc ? {
        crc: {
          label: 'CRC',
          metrics: [
            { ...Lan.metrics.crc_errors, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.generic },
          ],
        },
      } : {}),
    };
    return single;
  }

  /** FortiSwitch device-level single tabs (aggregated across child ports). */
  private static fortiswitchDeviceSingle() {
    const childSubsystem = 'physical';
    const areaIn = (metric: keyof typeof Lan.metrics) => ({
      label: '',
      childSubsystem,
      metrics: [
        { ...Lan.metrics[metric], type: CHART_TYPE.area, stacked: true, order: 0 },
      ],
    });
    return {
      bits_data_in:   { ...areaIn('bits_data_in'),   label: 'In [b]' },
      bits_data_out:  { ...areaIn('bits_data_out'),  label: 'Out [b]' },
      data_in:        { ...areaIn('data_in'),        label: 'In [B]' },
      data_out:       { ...areaIn('data_out'),       label: 'Out [B]' },
      utilization_in: {
        label: 'In [%]',
        childSubsystem,
        metrics: [
          { ...Lan.metrics.utilization_in, type: CHART_TYPE.line, stacked: false, order: 0 },
        ],
      },
      utilization_out: {
        label: 'Out [%]',
        childSubsystem,
        metrics: [
          { ...Lan.metrics.utilization_out, type: CHART_TYPE.line, stacked: false, order: 0 },
        ],
      },
      packet: {
        label: 'Packet',
        childSubsystem,
        metrics: [
          { ...Lan.metrics.unicast_pkts_in, type: CHART_TYPE.area, stacked: true, order: 0 },
          { ...Lan.metrics.unicast_pkts_out, type: CHART_TYPE.area, stacked: true, order: 1 },
        ],
      },
      crc: {
        label: 'CRC',
        childSubsystem,
        metrics: [
          { ...Lan.metrics.crc_errors, type: CHART_TYPE.area, stacked: true, order: 0, color: Color.fortinet.generic },
        ],
      },
      poe: {
        label: 'PoE Power',
        childSubsystem,
        metrics: [
          { ...Lan.metrics.power_usage, type: CHART_TYPE.area, stacked: true, order: 0, color: Color.fortinet.generic },
        ],
      },
      // Device-level health (managed-switch/health). No childSubsystem -> plotted
      // against the switch device item. Drives the per-switch System page tabs.
      cpu_percent: {
        label: 'CPU %',
        metrics: [
          { ...Lan.metrics.cpu_usage, type: CHART_TYPE.line, stacked: false, order: 0 },
        ],
      },
      memory_percent: {
        label: 'Memory %',
        metrics: [
          { ...Lan.metrics.memory_used_percent, type: CHART_TYPE.line, stacked: false, order: 0 },
        ],
      },
      temperature: {
        label: 'Temperature',
        metrics: [
          { ...Lan.metrics.temperature, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.hardware.temperature },
        ],
      },
    };
  }

  static technology: ITechnology<IStorageSubsystem> = {
    lancisco: {
      label: 'LAN Cisco',
      subsystems: {
        device: {
          label: "Device",
          pingable: true,
          customLinks: true,
          healthStatus: true,
          overview: {
            ...defaultOverview,
            graphs: [
              {
                label: "CPU",
                partialMetrics: [
                  {
                    metric: 'cpu_system',
                    type: 'line',
                    stacked: false
                  }
                ],
                childSubsystem: 'cpu'
              },
              {
                label: "Memory",
                partialMetrics: [
                  {
                    metric: 'memory_used_percent',
                    type: 'line',
                    stacked: false
                  }
                ],
                childSubsystem: 'memory'
              }
            ]
          },
          totals: {},
          single: {},
          metrics: {
            bits_data_in: this.metrics.bits_data_in,
            bits_data_out: this.metrics.bits_data_out,
            data_in: this.metrics.data_in,
            data_out: this.metrics.data_out,
            //utilization_in: this.metrics.utilization_in,
            //utilization_out: this.metrics.utilization_out,
            unicast_pkts_in: this.metrics.unicast_pkts_in,
            unicast_pkts_out: this.metrics.unicast_pkts_out,
            error_in: this.metrics.error_in,
            error_out: this.metrics.error_out,
            discards_in: this.metrics.discards_in,
            discards_out: this.metrics.discards_out,
            cpu_system: this.metrics.cpu_system,
            memory_used_percent: this.metrics.memory_used_percent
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
            data:   Lan.canonicalPortDataTotals({ utilization: true, sfp: true }),
            packet: Lan.canonicalPortPacketTotals(),
          },
          single: {
            bits_data: this.tabs.single.data.bits_data,
            data: this.tabs.single.data.data,
            utilization: this.tabs.single.data.utilization,
            packet: this.tabs.single.packet.packet,
            error: this.tabs.single.packet.error,
            discards: this.tabs.single.packet.discards,
            sfp_power: this.tabs.single.sfp_power.sfp_power,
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
          totals: {
            data: {
              label: "Data",
              tabs: {
                bits_data_in: this.tabs.totals.data.bits_data_in,
                bits_data_out: this.tabs.totals.data.bits_data_out,
                data_in: this.tabs.totals.data.data_in,
                data_out: this.tabs.totals.data.data_out,
                utilization_in: this.tabs.totals.data.utilization_in,
                utilization_out: this.tabs.totals.data.utilization_out,
              }
            },
            packet: {
              label: "Packet",
              tabs: {
                unicast_pkts_in: this.tabs.totals.packet.unicast_pkts_in,
                unicast_pkts_out: this.tabs.totals.packet.unicast_pkts_out,
                error_in: this.tabs.totals.packet.error_in,
                error_out: this.tabs.totals.packet.error_out,
                discards_in: this.tabs.totals.packet.discards_in,
                discards_out: this.tabs.totals.packet.discards_out,
              }
            },
          },
          single: {
            bits_data: this.tabs.single.data.bits_data,
            data: this.tabs.single.data.data,
            utilization: this.tabs.single.data.utilization,
            packet: this.tabs.single.packet.packet,
            error: this.tabs.single.packet.error,
            discards: this.tabs.single.packet.discards,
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
            cpu_system: this.metrics.cpu_system,
          },
        },
        memory: {
          label: "Memory",
          totals: {},
          single: {},
          metrics: {
            memory_used_percent: this.metrics.memory_used_percent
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
          totals: {
            data: {
              label: "Data",
              tabs: {
                bits_data_in: this.tabs.totals.data.bits_data_in,
                bits_data_out: this.tabs.totals.data.bits_data_out,
                data_in: this.tabs.totals.data.data_in,
                data_out: this.tabs.totals.data.data_out,
                utilization_in: this.tabs.totals.data.utilization_in,
                utilization_out: this.tabs.totals.data.utilization_out,
              }
            },
            packet: {
              label: "Packet",
              tabs: {
                unicast_pkts_in: this.tabs.totals.packet.unicast_pkts_in,
                unicast_pkts_out: this.tabs.totals.packet.unicast_pkts_out,
                error_in: this.tabs.totals.packet.error_in,
                error_out: this.tabs.totals.packet.error_out,
                discards_in: this.tabs.totals.packet.discards_in,
                discards_out: this.tabs.totals.packet.discards_out,
              }
            },
          },
          single: {
            bits_data: this.tabs.single.data.bits_data,
            data: this.tabs.single.data.data,
            utilization: this.tabs.single.data.utilization,
            packet: this.tabs.single.packet.packet,
            error: this.tabs.single.packet.error,
            discards: this.tabs.single.packet.discards,
          },
        },
      },
    },
    lanothers: {
      label: 'LAN Others',
      subsystems: {
        device: {
          label: "Device",
          pingable: true,
          customLinks: true,
          healthStatus: true,
          overview: defaultOverview,
          totals: {},
          single: {},
          metrics: {
            bits_data_in: this.metrics.bits_data_in,
            bits_data_out: this.metrics.bits_data_out,
            data_in: this.metrics.data_in,
            data_out: this.metrics.data_out,
            utilization_in: this.metrics.utilization_in,
            utilization_out: this.metrics.utilization_out,
            unicast_pkts_in: this.metrics.unicast_pkts_in,
            unicast_pkts_out: this.metrics.unicast_pkts_out,
            error_in: this.metrics.error_in,
            error_out: this.metrics.error_out,
            discards_in: this.metrics.discards_in,
            discards_out: this.metrics.discards_out,
            cpu_system: this.metrics.cpu_system,
            memory_used_percent: this.metrics.memory_used_percent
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
            data:   Lan.canonicalPortDataTotals({ utilization: true }),
            packet: Lan.canonicalPortPacketTotals(),
          },
          single: {
            bits_data: this.tabs.single.data.bits_data,
            data: this.tabs.single.data.data,
            utilization: this.tabs.single.data.utilization,
            packet: this.tabs.single.packet.packet,
            error: this.tabs.single.packet.error,
            discards: this.tabs.single.packet.discards,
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
          totals: {
            data: {
              label: "Data",
              tabs: {
                bits_data_in: this.tabs.totals.data.bits_data_in,
                bits_data_out: this.tabs.totals.data.bits_data_out,
                data_in: this.tabs.totals.data.data_in,
                data_out: this.tabs.totals.data.data_out,
                utilization_in: this.tabs.totals.data.utilization_in,
                utilization_out: this.tabs.totals.data.utilization_out,
              }
            },
            packet: {
              label: "Packet",
              tabs: {
                unicast_pkts_in: this.tabs.totals.packet.unicast_pkts_in,
                unicast_pkts_out: this.tabs.totals.packet.unicast_pkts_out,
                error_in: this.tabs.totals.packet.error_in,
                error_out: this.tabs.totals.packet.error_out,
                discards_in: this.tabs.totals.packet.discards_in,
                discards_out: this.tabs.totals.packet.discards_out,
              }
            },
          },
          single: {
            bits_data: this.tabs.single.data.bits_data,
            data: this.tabs.single.data.data,
            utilization: this.tabs.single.data.utilization,
            packet: this.tabs.single.packet.packet,
            error: this.tabs.single.packet.error,
            discards: this.tabs.single.packet.discards,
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
          totals: {
            data: {
              label: "Data",
              tabs: {
                bits_data_in: this.tabs.totals.data.bits_data_in,
                bits_data_out: this.tabs.totals.data.bits_data_out,
                data_in: this.tabs.totals.data.data_in,
                data_out: this.tabs.totals.data.data_out,
                utilization_in: this.tabs.totals.data.utilization_in,
                utilization_out: this.tabs.totals.data.utilization_out,
              }
            },
            packet: {
              label: "Packet",
              tabs: {
                unicast_pkts_in: this.tabs.totals.packet.unicast_pkts_in,
                unicast_pkts_out: this.tabs.totals.packet.unicast_pkts_out,
                error_in: this.tabs.totals.packet.error_in,
                error_out: this.tabs.totals.packet.error_out,
                discards_in: this.tabs.totals.packet.discards_in,
                discards_out: this.tabs.totals.packet.discards_out,
              }
            },
          },
          single: {
            bits_data: this.tabs.single.data.bits_data,
            data: this.tabs.single.data.data,
            utilization: this.tabs.single.data.utilization,
            packet: this.tabs.single.packet.packet,
            error: this.tabs.single.packet.error,
            discards: this.tabs.single.packet.discards,
          },
        },
      },
    },
    firewallcisco: {
      label: 'Cisco Firewall',
      subsystems: {
        device: {
          label: 'Device',
          pingable: true,
          healthStatus: true,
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
            graphs: [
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
                label: 'Interface Data [b]',
                partialMetrics: [
                  { metric: 'bits_data_in',  type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.throughput.in },
                  { metric: 'bits_data_out', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.fortinet.throughput.out },
                ],
                childSubsystem: 'physical',
                skipNull: true,
              },
            ],
          },
          totals: {},
          single: {},
          metrics: {
            bits_data_in:        this.metrics.bits_data_in,
            bits_data_out:       this.metrics.bits_data_out,
            data_in:             this.metrics.data_in,
            data_out:            this.metrics.data_out,
            unicast_pkts_in:     this.metrics.unicast_pkts_in,
            unicast_pkts_out:    this.metrics.unicast_pkts_out,
            error_in:            this.metrics.error_in,
            error_out:           this.metrics.error_out,
            discards_in:         this.metrics.discards_in,
            discards_out:        this.metrics.discards_out,
            cpu_usage:           this.metrics.cpu_usage,
            memory_used_percent: this.metrics.memory_used_percent,
            ssl_users:           this.metrics.ssl_users,
            ssl_tunnels:         this.metrics.ssl_tunnels,
          },
          configuration: {
            ip_address: { label: 'IP' },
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
            working_state: { label: 'State' },
            operational_status: { label: 'Operational status' },
            admin_status: { label: 'Admin status' },
            description: { label: 'Description' },
          },
          totals: {
            data: Lan.canonicalPortDataTotals({ utilization: true }),
            packet: Lan.canonicalPortPacketTotals(),
          },
          single: {
            ...Lan.canonicalPortSingle(),
          },
        },
        portchannel: {
          label: 'Port Channel',
          aliases: true,
          configuration: {
            alias: { label: 'Alias' },
            speed: { label: 'Speed', ...metricTypes.network_speed, decimal: 0, detection: true },
            working_state: { label: 'State' },
            operational_status: { label: 'Operational status' },
            admin_status: { label: 'Admin status' },
            description: { label: 'Description' },
          },
          totals: {
            data: Lan.canonicalPortDataTotals({ utilization: true }),
            packet: Lan.canonicalPortPacketTotals(),
          },
          single: {
            ...Lan.canonicalPortSingle(),
          },
        },
        ha_port: {
          label: 'HA Interface',
          aliases: true,
          configuration: {
            alias: { label: 'Alias' },
            speed: { label: 'Speed', ...metricTypes.network_speed, decimal: 0, detection: true },
            working_state: { label: 'State' },
            operational_status: { label: 'Operational status' },
            admin_status: { label: 'Admin status' },
          },
          totals: {
            data: Lan.canonicalPortDataTotals({ utilization: true }),
            packet: Lan.canonicalPortPacketTotals(),
          },
          single: {
            ...Lan.canonicalPortSingle(),
          },
        },
        vlan: {
          label: 'VLAN Interface',
          aliases: true,
          configuration: {
            alias: { label: 'Alias' },
            speed: { label: 'Speed', ...metricTypes.network_speed, decimal: 0, detection: true },
            working_state: { label: 'State' },
            operational_status: { label: 'Operational status' },
            admin_status: { label: 'Admin status' },
            description: { label: 'Description' },
          },
          totals: {
            data: Lan.canonicalPortDataTotals({ utilization: false }),
            packet: Lan.canonicalPortPacketTotals(),
          },
          single: {
            ...Lan.canonicalPortSingle(),
          },
        },
        cpu: {
          label: 'CPU',
          totals: {},
          single: {},
          metrics: { cpu_usage: this.metrics.cpu_usage },
        },
        memory: {
          label: 'Memory',
          totals: {},
          single: {},
          metrics: { memory_used_percent: this.metrics.memory_used_percent },
        },
        firewall: {
          label: 'Firewall Engine',
          totals: {
            connections: {
              label: 'Connections',
              tabs: {
                active_connections: {
                  label: 'Active Connections',
                  metrics: [{ ...this.metrics.active_connections, type: CHART_TYPE.line, stacked: false, order: 0 }],
                },
                connection_rate: {
                  label: 'Connection Rate',
                  metrics: [{ ...this.metrics.connection_rate, type: CHART_TYPE.line, stacked: false, order: 0 }],
                },
                max_connections: {
                  label: 'Max Connections',
                  metrics: [{ ...this.metrics.max_connections, type: CHART_TYPE.line, stacked: false, order: 0 }],
                },
                nat_translations: {
                  label: 'NAT Translations',
                  metrics: [{ ...this.metrics.nat_translations, type: CHART_TYPE.line, stacked: false, order: 0 }],
                },
              },
            },
            drops: {
              label: 'Drops',
              tabs: {
                packets_dropped: {
                  label: 'Packets Dropped',
                  metrics: [{ ...this.metrics.packets_dropped, type: CHART_TYPE.line, stacked: false, order: 0 }],
                },
                firewall_drops: {
                  label: 'Firewall Drops',
                  metrics: [{ ...this.metrics.firewall_drops, type: CHART_TYPE.line, stacked: false, order: 0 }],
                },
              },
            },
          },
          single: {
            connections: {
              label: 'Connections',
              metrics: [
                { ...this.metrics.active_connections, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                { ...this.metrics.connection_rate, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
              ],
            },
            drops: {
              label: 'Drops',
              metrics: [
                { ...this.metrics.packets_dropped, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                { ...this.metrics.firewall_drops, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
              ],
            },
          },
          metrics: {
            active_connections: this.metrics.active_connections,
            connection_rate: this.metrics.connection_rate,
            max_connections: this.metrics.max_connections,
            packets_dropped: this.metrics.packets_dropped,
            firewall_drops: this.metrics.firewall_drops,
            nat_translations: this.metrics.nat_translations,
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
                  metrics: [{ ...this.metrics.ipsec_tunnels, type: CHART_TYPE.line, stacked: false, order: 0 }],
                },
                ike_active_tunnels: {
                  label: 'IKE Tunnels',
                  metrics: [{ ...this.metrics.ike_active_tunnels, type: CHART_TYPE.line, stacked: false, order: 0 }],
                },
                vpn_sessions: {
                  label: 'VPN Sessions',
                  metrics: [{ ...this.metrics.vpn_sessions, type: CHART_TYPE.line, stacked: false, order: 0 }],
                },
              },
            },
            traffic: {
              label: 'Traffic',
              tabs: {
                ipsec_rx_bits: {
                  label: 'IPsec RX',
                  metrics: [{ ...this.metrics.ipsec_rx_bits, type: CHART_TYPE.area, stacked: true, order: 0 }],
                },
                ipsec_tx_bits: {
                  label: 'IPsec TX',
                  metrics: [{ ...this.metrics.ipsec_tx_bits, type: CHART_TYPE.area, stacked: true, order: 0 }],
                },
                ike_rx_bits: {
                  label: 'IKE RX',
                  metrics: [{ ...this.metrics.ike_rx_bits, type: CHART_TYPE.area, stacked: true, order: 0 }],
                },
                ike_tx_bits: {
                  label: 'IKE TX',
                  metrics: [{ ...this.metrics.ike_tx_bits, type: CHART_TYPE.area, stacked: true, order: 0 }],
                },
              },
            },
          },
          single: {
            tunnels: {
              label: 'Tunnels & Sessions',
              metrics: [
                { ...this.metrics.ipsec_tunnels,      type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                { ...this.metrics.ike_active_tunnels, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
                { ...this.metrics.vpn_sessions,       type: CHART_TYPE.line, stacked: false, order: 2 },
              ],
            },
            ipsec_traffic: {
              label: 'IPsec Traffic',
              metrics: [
                { ...this.metrics.ipsec_rx_bits, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                { ...this.metrics.ipsec_tx_bits, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
              ],
            },
            ike_traffic: {
              label: 'IKE Traffic',
              metrics: [
                { ...this.metrics.ike_rx_bits, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                { ...this.metrics.ike_tx_bits, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
              ],
            },
          },
          metrics: {
            ipsec_tunnels:      this.metrics.ipsec_tunnels,
            ike_active_tunnels: this.metrics.ike_active_tunnels,
            vpn_sessions:       this.metrics.vpn_sessions,
            ipsec_rx_bits:      this.metrics.ipsec_rx_bits,
            ipsec_tx_bits:      this.metrics.ipsec_tx_bits,
            ike_rx_bits:        this.metrics.ike_rx_bits,
            ike_tx_bits:        this.metrics.ike_tx_bits,
          },
        },
        ha: {
          label: 'HA',
          totals: {},
          single: {
            ha_role: {
              label: 'HA Active Role',
              metrics: [
                { ...this.metrics.ha_role_active, type: CHART_TYPE.line, stacked: false, order: 0 },
              ],
            },
          },
          metrics: {
            ha_role_active: this.metrics.ha_role_active,
          },
        },
        nat: {
          label: 'NAT',
          totals: {},
          single: {
            translations: {
              label: 'NAT Translations',
              metrics: [
                { ...this.metrics.nat_translations,      type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                { ...this.metrics.nat_translation_misses, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
              ],
            },
          },
          metrics: {
            nat_translations:       this.metrics.nat_translations,
            nat_translation_misses: this.metrics.nat_translation_misses,
          },
        },
        inspection: {
          label: 'Security Inspection',
          totals: {},
          single: {
            threats: {
              label: 'Threats',
              metrics: [
                { ...this.metrics.virus_events_total, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.security.virus },
                { ...this.metrics.ips_events_total,   type: CHART_TYPE.line, stacked: false, order: 1, color: Color.fortinet.security.ips },
              ],
            },
            url_filter: {
              label: 'URL Filtering',
              metrics: [
                { ...this.metrics.url_filter_requests, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                { ...this.metrics.url_filter_blocked,  type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
              ],
            },
            auth: {
              label: 'Authentication',
              metrics: [
                { ...this.metrics.auth_requests, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                { ...this.metrics.auth_failures, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
              ],
            },
          },
          metrics: {
            virus_events_total:  this.metrics.virus_events_total,
            ips_events_total:    this.metrics.ips_events_total,
            url_filter_requests: this.metrics.url_filter_requests,
            url_filter_blocked:  this.metrics.url_filter_blocked,
            auth_requests:       this.metrics.auth_requests,
            auth_failures:       this.metrics.auth_failures,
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
                { ...this.metrics.bgp_peer_up,     type: CHART_TYPE.line, stacked: false, order: 0 },
                { ...this.metrics.bgp_established_time, type: CHART_TYPE.line, stacked: false, order: 1 },
              ],
            },
            updates: {
              label: 'BGP Updates',
              metrics: [
                { ...this.metrics.bgp_updates_in,  type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                { ...this.metrics.bgp_updates_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
              ],
            },
          },
          metrics: {
            bgp_peer_up:          this.metrics.bgp_peer_up,
            bgp_updates_in:       this.metrics.bgp_updates_in,
            bgp_updates_out:      this.metrics.bgp_updates_out,
            bgp_established_time: this.metrics.bgp_established_time,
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
                { ...this.metrics.qos_class_in_bytes,  type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                { ...this.metrics.qos_class_out_bytes, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
              ],
            },
            drops: {
              label: 'Class Drops',
              metrics: [
                { ...this.metrics.qos_class_drops, type: CHART_TYPE.line, stacked: false, order: 0 },
              ],
            },
          },
          metrics: {
            qos_class_in_bytes:  this.metrics.qos_class_in_bytes,
            qos_class_out_bytes: this.metrics.qos_class_out_bytes,
            qos_class_drops:     this.metrics.qos_class_drops,
          },
          configuration: {
            alias: { label: 'Class Name' },
          },
        },
      },
    },
    fortigate: {
      label: 'FortiGate',
      subsystems: {
        device: {
          label: 'Device',
          pingable: true,
          customLinks: true,
          healthStatus: true,
          excluded: {
            customGroup: Lan.fortigateDeviceToolExcludedMetrics(),
            alerting: Lan.fortigateDeviceToolExcludedMetrics(),
            reporter: Lan.fortigateDeviceToolExcludedMetrics(),
          },
          overview: {
            sectionsOrder: ['configuration', 'healthStatus'],
            sections: {
              configuration: {
                'System': {
                  keys: [
                    'model', 'firmware_version', 'serial', 'hostname',
                    'log_disk_status', 'sensor_alarms',
                  ],
                },
                'Network': { keys: ['ip_address'] },
                'HA': { keys: ['ha_mode', 'ha_role'] },
                'Management': {
                  keys: [
                    'fortimanager_ip', 'fortimanager_status', 'fortimanager_registration',
                    'fortianalyzer_device', 'fortianalyzer_status', 'fortianalyzer_registration',
                    'ntp_selected', 'ntp_synchronized',
                  ],
                },
                'Capabilities': {
                  keys: [
                    'has_vpn', 'has_ssl_vpn', 'has_sdwan', 'has_bgp', 'has_ospf',
                    'has_ha', 'has_fortiswitch', 'has_fortiap', 'has_link_monitor',
                  ],
                  collapse: true,
                },
              },
              healthStatus: true,
            },
            simpleGraphs: [
              { metric: 'cpu_usage',             label: 'CPU %' },
              { metric: 'memory_used_percent',   label: 'Memory %' },
              { metric: 'sessions_total',        label: 'Sessions' },
              { metric: 'sessions_used_percent', label: 'Sessions Used %' },
              { metric: 'ssl_users',             label: 'SSL VPN users' },
            ],
            graphs: [
              {
                label: 'Setup Rate',
                partialMetrics: [
                  { metric: 'setup_rate', type: CHART_TYPE.line, stacked: false },
                ],
                skipNull: true,
              },
              {
                label: 'WAN Data [b]',
                partialMetrics: [
                  { metric: 'bits_data_in',  type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                  { metric: 'bits_data_out', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
                ],
                childSubsystem: 'physical',
                skipNull: true,
              },
            ],
          },
          totals: {},
          single: {
            cpu: {
              label: 'CPU',
              metrics: [
                { ...this.metrics.cpu_wait, label: 'IO Wait', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.fortinet.cpu.wait },
                { ...this.metrics.cpu_system, label: 'System', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.fortinet.cpu.system },
                { ...this.metrics.cpu_user, label: 'User', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.fortinet.cpu.user },
                { ...this.metrics.cpu_idle, label: 'Idle', type: CHART_TYPE.area, stacked: true, order: 3, color: Color.fortinet.cpu.idle },
              ],
            },
            cpu_cores: {
              label: 'CPU %',
              metrics: [
                { ...this.metrics.cpu_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.cpu.usage },
              ],
            },
            memory: {
              label: 'Memory',
              metrics: [
                { ...this.metrics.memory_used, type: CHART_TYPE.line, stacked: false, order: 0 },
                { ...this.metrics.memory_free, type: CHART_TYPE.line, stacked: false, order: 1 },
                { ...this.metrics.memory_freeable, type: CHART_TYPE.line, stacked: false, order: 2 },
              ],
            },
            memory_percent: {
              label: 'Memory %',
              metrics: [
                { ...this.metrics.memory_used_percent, type: CHART_TYPE.line, stacked: false, order: 0 },
              ],
            },
            sessions: {
              label: 'Sessions',
              subTabs: [
                {
                  label: 'Total',
                  tabId: 'sessions-count',
                  metrics: [
                    { ...this.metrics.sessions_total, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.sessions },
                    { ...this.metrics.ipv4_sessions_total, type: CHART_TYPE.line, stacked: false, order: 1 },
                    { ...this.metrics.ipv6_sessions_total, type: CHART_TYPE.line, stacked: false, order: 2 },
                  ],
                },
                {
                  label: 'Percent',
                  tabId: 'sessions-percent',
                  metrics: [
                    { ...this.metrics.sessions_used_percent, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.sessions },
                  ],
                },
              ],
            },
            setup_rate: {
              label: 'Setup Rate',
              metrics: [
                { ...this.metrics.setup_rate, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.generic },
              ],
            },
            ssl_vpn: {
              label: 'SSL VPN',
              metrics: [
                { ...this.metrics.ssl_users, type: CHART_TYPE.line, stacked: false, order: 0 },
                { ...this.metrics.ssl_tunnels, type: CHART_TYPE.line, stacked: false, order: 1 },
                { ...this.metrics.ssl_connections, type: CHART_TYPE.line, stacked: false, order: 2 },
              ],
            },
          },
          metrics: {
            cpu_usage: this.metrics.cpu_usage,
            memory_used_percent: this.metrics.memory_used_percent,
            sessions_total: this.metrics.sessions_total,
            ipv4_sessions_total: this.metrics.ipv4_sessions_total,
            ipv6_sessions_total: this.metrics.ipv6_sessions_total,
            sessions_used_percent: this.metrics.sessions_used_percent,
            setup_rate: this.metrics.setup_rate,
            sensor_temperature: this.metrics.sensor_temperature,
            sensor_alarms_total: this.metrics.sensor_alarms_total,
            cpu_user: this.metrics.cpu_user,
            cpu_system: this.metrics.cpu_system,
            cpu_idle: this.metrics.cpu_idle,
            cpu_wait: this.metrics.cpu_wait,
            memory_used: this.metrics.memory_used,
            memory_free: this.metrics.memory_free,
            memory_freeable: this.metrics.memory_freeable,
            ssl_users: this.metrics.ssl_users,
            ssl_tunnels: this.metrics.ssl_tunnels,
            ssl_connections: this.metrics.ssl_connections,
            ...Lan.fortigateDeviceRollupMetrics(),
          },
          configuration: {
            ip_address:        { label: 'IP' },
            sysLocation:       { label: 'Location' },
            model:             { label: 'Model' },
            version:           { label: 'OS Version', detection: true },
            build:             { label: 'Build' },
            firmware_version:  { label: 'Firmware version' },
            firmware_updates_available: { label: 'Available firmware updates' },
            firmware_product:  { label: 'Firmware product' },
            hostname:          { label: 'Hostname' },
            up_time:           { label: 'Days up' },
            serial:            { label: 'Serial' },
            log_disk_status:   { label: 'Log disk status' },
            ntp_servers:       { label: 'NTP servers' },
            ntp_selected:      { label: 'NTP selected' },
            ntp_stratum:       { label: 'NTP stratum' },
            ntp_synchronized:  { label: 'NTP synchronized', detection: true },
            ha_role:           { label: 'HA Role' },
            fortimanager_ip:             { label: 'FortiManager IP' },
            fortimanager_status:         { label: 'FortiManager status' },
            fortimanager_registration:   { label: 'FortiManager registration' },
            fortianalyzer_device:        { label: 'FortiAnalyzer device' },
            fortianalyzer_status:        { label: 'FortiAnalyzer status' },
            fortianalyzer_registration:  { label: 'FortiAnalyzer registration' },
            central_mgmt_mode:           { label: 'Central mgmt mode' },
            central_mgmt_status:         { label: 'Central mgmt status' },
            central_mgmt_server:         { label: 'Central mgmt server' },
            total_ports:       { label: 'Total ports', detection: true },
            isl_ports:         { label: 'ISL ports', detection: true },
            unused_ports:      { label: 'Unused ports', detection: true },
            ha_mode:           { label: 'HA Mode' },
            central_management: { label: 'Central Mgmt', detection: true },
            license_status:    { label: 'License Status' },
            cert_count:        { label: 'Certificates', detection: true },
            cert_expiring_soon: { label: 'Cert Expiring' },
            cert_next_expiry:  { label: 'Next Cert Expiry' },
            has_vpn:           { label: 'IPsec VPN', detection: true },
            has_sdwan:         { label: 'SD-WAN', detection: true },
            has_bgp:           { label: 'BGP', detection: true },
            has_ospf:          { label: 'OSPF', detection: true },
            has_ha:            { label: 'HA Cluster', detection: true },
            has_fortiswitch:   { label: 'Managed Switches', detection: true },
            has_fortiap:       { label: 'Managed APs', detection: true },
            has_link_monitor:  { label: 'Link', detection: true },
            has_ssl_vpn:       { label: 'SSL VPN', detection: true },
          },
        },
        sensor: {
          label: 'Sensor',
          configuration: {
            sensor_id:                  { label: 'ID' },
            sensor_name:                { label: 'Name' },
            sensor_type:                { label: 'Type' },
            threshold_upper_critical:   { label: 'Upper Critical' },
            threshold_upper_non_critical: { label: 'Upper Warning' },
            threshold_lower_critical:   { label: 'Lower Critical' },
            threshold_lower_non_critical: { label: 'Lower Warning' },
          },
          metrics: {
            temperature: this.metrics.temperature,
            fan_speed:   this.metrics.fan_speed,
            voltage:     this.metrics.voltage,
          },
          totals: {
            total: {
              label: 'Total',
              tabs: {
                temperature: {
                  label: 'Temperature',
                  metrics: [
                    { ...this.metrics.temperature, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.hardware.temperature },
                  ],
                },
                fan: {
                  label: 'Fan',
                  metrics: [
                    { ...this.metrics.fan_speed, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.hardware.fan },
                  ],
                },
                voltage: {
                  label: 'Voltage',
                  metrics: [
                    { ...this.metrics.voltage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.hardware.voltage },
                  ],
                },
              },
            },
            temperature: {
              label: 'Temperature',
              tabs: {
                temperature: {
                  label: 'Temperature',
                  metrics: [
                    { ...this.metrics.temperature, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.hardware.temperature },
                  ],
                },
              },
            },
            fan: {
              label: 'Fan',
              tabs: {
                fan_rpm: {
                  label: 'Fan RPM',
                  metrics: [
                    { ...this.metrics.fan_speed, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.hardware.fan },
                  ],
                },
              },
            },
            voltage: {
              label: 'Voltage',
              tabs: {
                voltage: {
                  label: 'Voltage',
                  metrics: [
                    { ...this.metrics.voltage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.hardware.voltage },
                  ],
                },
              },
            },
          },
          single: {
            temperature: {
              label: 'Temperature',
              metrics: [
                { ...this.metrics.temperature, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.hardware.temperature },
              ],
            },
            fan: {
              label: 'Fan',
              metrics: [
                { ...this.metrics.fan_speed, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.hardware.fan },
              ],
            },
            voltage: {
              label: 'Voltage',
              metrics: [
                { ...this.metrics.voltage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.hardware.voltage },
              ],
            },
          },
        },
        vdom: {
          label: 'VDOM',
          metrics: {
            cpu_usage: this.metrics.cpu_usage,
            memory_used_percent: this.metrics.memory_used_percent,
            sessions_total: this.metrics.sessions_total,
            ipv4_sessions_total: this.metrics.ipv4_sessions_total,
            ipv6_sessions_total: this.metrics.ipv6_sessions_total,
            setup_ratio: this.metrics.setup_ratio,
          },
          configuration: {
            max_session:     { label: 'Max Sessions' },
            current_session: { label: 'Current Sessions' },
          },
          totals: {
            total: {
              label: 'Total',
              tabs: {
                cpu: {
                  label: 'CPU %',
                  metrics: [
                    { ...this.metrics.cpu_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                  ],
                },
                memory: {
                  label: 'Memory %',
                  metrics: [
                    { ...this.metrics.memory_used_percent, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.memory.usedPercent },
                  ],
                },
                sessions: {
                  label: 'Sessions',
                  metrics: [
                    { ...this.metrics.sessions_total, type: CHART_TYPE.area, stacked: true, order: 0 },
                  ],
                },
                setup_rate: {
                  label: 'Setup Rate',
                  metrics: [
                    { ...this.metrics.setup_ratio, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.generic },
                  ],
                },
              },
            },
            summary: {
              label: 'Summary',
              tabs: {
                cpu: {
                  label: 'CPU %',
                  metrics: [
                    { ...this.metrics.cpu_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                  ],
                },
                memory: {
                  label: 'Memory %',
                  metrics: [
                    { ...this.metrics.memory_used_percent, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.memory.usedPercent },
                  ],
                },
                sessions: {
                  label: 'Sessions',
                  metrics: [
                    { ...this.metrics.sessions_total, type: CHART_TYPE.area, stacked: true, order: 0 },
                  ],
                },
                setup_rate: {
                  label: 'Setup Rate',
                  metrics: [
                    { ...this.metrics.setup_ratio, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.generic },
                  ],
                },
              },
            },
          },
          single: {
            cpu: {
              label: 'CPU %',
              metrics: [
                { ...this.metrics.cpu_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
              ],
            },
            memory: {
              label: 'Memory %',
              metrics: [
                { ...this.metrics.memory_used_percent, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.memory.usedPercent },
              ],
            },
            sessions: {
              label: 'Sessions',
              metrics: [
                { ...this.metrics.sessions_total, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.sessions },
              ],
            },
            setup_rate: {
              label: 'Setup Rate',
              metrics: [
                { ...this.metrics.setup_ratio, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.generic },
              ],
            },
          },
        },
        cpucore: {
          label: 'CPU',
          configuration: {
            core_index: { label: 'Core Index' },
            core_label: { label: 'Core Label' },
          },
          metrics: {
            cpu_usage: this.metrics.cpu_usage,
            cpu_user: this.metrics.cpu_user,
            cpu_system: this.metrics.cpu_system,
            cpu_idle: this.metrics.cpu_idle,
            cpu_wait: this.metrics.cpu_wait,
          },
          totals: {
            profile: {
              label: 'CPU %',
              tabs: {
                usage: {
                  label: 'CPU %',
                  metrics: [
                    { ...this.metrics.cpu_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.cpu.usage },
                  ],
                },
              },
            },
          },
          single: {
            profile: {
              label: 'CPU %',
              metrics: [
                { ...this.metrics.cpu_wait, label: 'IO Wait', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.fortinet.cpu.wait },
                { ...this.metrics.cpu_system, label: 'System', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.fortinet.cpu.system },
                { ...this.metrics.cpu_user, label: 'User', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.fortinet.cpu.user },
                { ...this.metrics.cpu_idle, label: 'Idle', type: CHART_TYPE.area, stacked: true, order: 3, color: Color.fortinet.cpu.idle },
              ],
            },
          },
        },
        physical: {
          label: 'Interface',
          aliases: true,
          configuration: {
            alias:              { label: 'Alias' },
            speed:              { label: 'Speed', ...metricTypes.network_speed, decimal: 0, detection: true },
            working_state:      { label: 'State' },
            operational_status: { label: 'Operational status' },
            admin_status:       { label: 'Admin status' },
            vlan_id:            { label: 'VLAN ID' },
            vlan_id_list:       { label: 'VLAN IDs', type: 'string' },
            vdom:               { label: 'VDOM' },
            description:        { label: 'Description' },
            mac_address:        { label: 'MAC address' },
            sfp_present:        { label: 'SFP Present' },
            sfp_vendor:         { label: 'SFP Vendor' },
            sfp_model:          { label: 'SFP Model' },
            duplex:             { label: 'Duplex' },
            isl:                { label: 'ISL' },
          },
          totals: {
            data: Lan.canonicalPortDataTotals({ utilization: true, shortLabels: true }),
            packet: Lan.canonicalPortPacketTotals({ omitDiscards: true }),
          },
          single: {
            ...Lan.canonicalPortSingle({ packetUnicastOnly: true, omitDiscards: true }),
          },
          // Port metrics are exposed through canonicalPortSingle, but its Packet
          // tab nests unicast_pkts_in/out under subTabs (not a flat `metrics`
          // array), so the page-scan label lookup can't resolve them. Declaring
          // the metrics map here lets getMetric resolve labels/units directly.
          metrics: {
            bits_data_in:     this.metrics.bits_data_in,
            bits_data_out:    this.metrics.bits_data_out,
            data_in:          this.metrics.data_in,
            data_out:         this.metrics.data_out,
            utilization_in:   this.metrics.utilization_in,
            utilization_out:  this.metrics.utilization_out,
            unicast_pkts_in:  this.metrics.unicast_pkts_in,
            unicast_pkts_out: this.metrics.unicast_pkts_out,
            error_in:         this.metrics.error_in,
            error_out:        this.metrics.error_out,
          },
        },
        vlan: {
          label: 'VLAN',
          aliases: true,
          configuration: {
            alias:              { label: 'Alias' },
            vdom:               { label: 'VDOM' },
            vlan_id:            { label: 'VLAN ID' },
            vlan_id_list:       { label: 'VLAN IDs', type: 'string' },
            parent_interface:   { label: 'Parent' },
            speed:              { label: 'Speed', ...metricTypes.network_speed, decimal: 0 },
            working_state:      { label: 'State' },
            operational_status: { label: 'Operational status' },
            admin_status:       { label: 'Admin status' },
            ip_address:         { label: 'IP address' },
            mac_address:        { label: 'MAC address' },
            isl:                { label: 'ISL' },
          },
          totals: {
            // Aggregate Totals mirror the per-item tab layout (Data [b]/[B] with
            // in+out lines, Packet, Error, Discards), summed across all VLANs.
            data: {
              label: 'Data',
              tabs: {
                bits_data: this.tabs.single.data.bits_data,
                data: this.tabs.single.data.data,
                packet: this.tabs.single.packet.packet,
                error: this.tabs.single.packet.error,
              },
            },
          },
          single: {
            bits_data:   this.tabs.single.data.bits_data,
            data:        this.tabs.single.data.data,
            packet:      this.tabs.single.packet.packet,
            error:       this.tabs.single.packet.error,
          },
        },
        portchannel: {
          label: 'Port Channel',
          aliases: true,
          customLinks: true,
          configuration: {
            alias:              { label: 'Alias' },
            vdom:               { label: 'VDOM' },
            aggregate_type:     { label: 'Aggregate' },
            aggregate_member:   { label: 'Members' },
            port_channel_members: { label: 'Port channel members' },
            speed:              { label: 'Speed', ...metricTypes.network_speed, decimal: 0 },
            working_state:      { label: 'State' },
            operational_status: { label: 'Operational status' },
            admin_status:       { label: 'Admin status' },
            vlan_id_list:       { label: 'VLAN IDs', type: 'string' },
            ip_address:         { label: 'IP address' },
            mac_address:        { label: 'MAC address' },
            isl:                { label: 'ISL' },
          },
          totals: {
            data: Lan.canonicalPortDataTotals({ utilization: true, shortLabels: true }),
            packet: {
              label: 'Packet',
              tabs: {
                error_in:    this.tabs.totals.packet.error_in,
                error_out:   this.tabs.totals.packet.error_out,
              },
            },
          },
          single: {
            bits_data:   this.tabs.single.data.bits_data,
            data:        this.tabs.single.data.data,
            utilization: this.tabs.single.data.utilization,
            error:       this.tabs.single.packet.error,
          },
        },
        tunnel: {
          label: 'Tunnel Interface',
          aliases: true,
          configuration: {
            alias:              { label: 'Alias' },
            vdom:               { label: 'VDOM' },
            working_state:      { label: 'State' },
            operational_status: { label: 'Operational status' },
            admin_status:       { label: 'Admin status' },
            ip_address:         { label: 'IP address' },
            mac_address:        { label: 'MAC address' },
          },
          totals: {
            total: {
              ...Lan.canonicalPortDataTotals({ shortLabels: true }),
              label: 'Total',
            },
            data: Lan.canonicalPortDataTotals({ shortLabels: true }),
          },
          single: {
            bits_data:   this.tabs.single.data.bits_data,
            data:        this.tabs.single.data.data,
            error:       this.tabs.single.packet.error,
          },
        },
        vpntunnel: {
          label: 'VPN Tunnel',
          configuration: {
            vdom:           { label: 'VDOM' },
            name:           { label: 'Tunnel' },
            type:           { label: 'Type' },
            remote_gateway: { label: 'Remote GW' },
            p2name:         { label: 'Phase-2' },
            proxy_src:      { label: 'Source' },
            proxy_dst:      { label: 'Destination' },
            tunnel_status:  { label: 'Status' },
            user_name:      { label: 'User' },
            remote_host:    { label: 'Remote Host' },
          },
          metrics: {
            ipsec_tx_bits: this.metrics.ipsec_tx_bits,
            ipsec_rx_bits: this.metrics.ipsec_rx_bits,
          },
          totals: {
            total: {
              label: 'Total',
              tabs: {
                throughput: {
                  label: 'Throughput',
                  metrics: [
                    { ...this.metrics.ipsec_rx_bits, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                    { ...this.metrics.ipsec_tx_bits, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
                  ],
                },
              },
            },
          },
          single: {
            throughput: {
              label: 'Throughput',
              metrics: [
                { ...this.metrics.ipsec_rx_bits, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                { ...this.metrics.ipsec_tx_bits, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
              ],
            },
          },
        },
        sdwanmember: {
          label: 'SD-WAN',
          configuration: {
            vdom:          { label: 'VDOM' },
            sla:           { label: 'SLA' },
            interface:     { label: 'Interface' },
            member_status: { label: 'Status' },
          },
          metrics: {
            resp_t:          this.metrics.resp_t,
            latency_jitter:  this.metrics.latency_jitter,
            packet_loss:     this.metrics.packet_loss,
            data_out:        this.metrics.data_out,
            data_in:         this.metrics.data_in,
            sessions_total:  this.metrics.sessions_total,
          },
          totals: {
            total: {
              label: 'Total',
              tabs: {
                sla: {
                  label: 'SLA',
                  metrics: [
                    { ...this.metrics.resp_t,     type: CHART_TYPE.line, stacked: false, order: 0 },
                    { ...this.metrics.latency_jitter,      type: CHART_TYPE.line, stacked: false, order: 1 },
                    { ...this.metrics.packet_loss, type: CHART_TYPE.line, stacked: false, order: 2 },
                  ],
                },
                bandwidth: {
                  label: 'Bandwidth',
                  metrics: [
                    { ...this.metrics.data_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                    { ...this.metrics.data_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
                  ],
                },
                sessions: {
                  label: 'Sessions',
                  metrics: [
                    { ...this.metrics.sessions_total, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.sessions },
                  ],
                },
              },
            },
          },
          single: {
            sla: {
              label: 'SLA',
              subTabs: [
                {
                  label: 'Latency',
                  metrics: [
                    { ...this.metrics.resp_t, type: CHART_TYPE.line, stacked: false, order: 0 },
                  ],
                },
                {
                  label: 'Jitter',
                  metrics: [
                    { ...this.metrics.latency_jitter, type: CHART_TYPE.line, stacked: false, order: 0 },
                  ],
                },
                {
                  label: 'Packet Loss',
                  metrics: [
                    { ...this.metrics.packet_loss, type: CHART_TYPE.line, stacked: false, order: 0 },
                  ],
                },
              ],
            },
            bandwidth: {
              label: 'Bandwidth',
              metrics: [
                { ...this.metrics.data_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                { ...this.metrics.data_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
              ],
            },
            sessions: {
              label: 'Sessions',
              metrics: [
                { ...this.metrics.sessions_total, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.sessions },
              ],
            },
          },
        },
        linkmonitor: {
          label: 'Link',
          configuration: {
            vdom:         { label: 'VDOM' },
            monitor:      { label: 'Monitor' },
            link:         { label: 'Link' },
            probe_status: { label: 'Status' },
          },
          metrics: {
            resp_t:          this.metrics.resp_t,
            latency_jitter:  this.metrics.latency_jitter,
            packet_loss:     this.metrics.packet_loss,
            data_out:        this.metrics.data_out,
            data_in:         this.metrics.data_in,
            sessions_total:  this.metrics.sessions_total,
          },
          totals: {
            total: {
              label: 'Total',
              tabs: {
                sla: {
                  label: 'SLA',
                  metrics: [
                    { ...this.metrics.resp_t,     type: CHART_TYPE.line, stacked: false, order: 0 },
                    { ...this.metrics.latency_jitter,      type: CHART_TYPE.line, stacked: false, order: 1 },
                    { ...this.metrics.packet_loss, type: CHART_TYPE.line, stacked: false, order: 2 },
                  ],
                },
                bandwidth: {
                  label: 'Bandwidth',
                  metrics: [
                    { ...this.metrics.data_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                    { ...this.metrics.data_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
                  ],
                },
                sessions: {
                  label: 'Sessions',
                  metrics: [
                    { ...this.metrics.sessions_total, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.sessions },
                  ],
                },
              },
            },
          },
          single: {
            sla: {
              label: 'SLA',
              subTabs: [
                {
                  label: 'Latency',
                  metrics: [
                    { ...this.metrics.resp_t, type: CHART_TYPE.line, stacked: false, order: 0 },
                  ],
                },
                {
                  label: 'Jitter',
                  metrics: [
                    { ...this.metrics.latency_jitter, type: CHART_TYPE.line, stacked: false, order: 0 },
                  ],
                },
                {
                  label: 'Packet Loss',
                  metrics: [
                    { ...this.metrics.packet_loss, type: CHART_TYPE.line, stacked: false, order: 0 },
                  ],
                },
              ],
            },
            bandwidth: {
              label: 'Bandwidth',
              metrics: [
                { ...this.metrics.data_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                { ...this.metrics.data_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
              ],
            },
            sessions: {
              label: 'Sessions',
              metrics: [
                { ...this.metrics.sessions_total, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.sessions },
              ],
            },
          },
        },
        bgpneighbor: {
          label: 'BGP Neighbor',
          excludedTools: {
            customGroup: true,
            alerting: true,
            reporter: true,
          },
          configuration: {
            vdom:         { label: 'VDOM' },
            neighbor_ip:  { label: 'Neighbor IP' },
            remote_as:    { label: 'Remote AS' },
            local_ip:     { label: 'Local IP' },
            protocol:     { label: 'Protocol' },
            admin_status: { label: 'Admin Status' },
            state:        { label: 'State' },
            paths:        { label: 'Paths' },
          },
          metrics: {},
          totals: {},
          single: {},
        },
        ospfneighbor: {
          label: 'OSPF Neighbor',
          excludedTools: {
            customGroup: true,
            alerting: true,
            reporter: true,
          },
          configuration: {
            vdom:        { label: 'VDOM' },
            neighbor_ip: { label: 'Neighbor IP' },
            router_id:   { label: 'Router ID' },
            priority:    { label: 'Priority' },
            state:       { label: 'State' },
          },
          metrics: {},
          totals: {},
          single: {},
        },
        hamember: {
          label: 'HA',
          configuration: {
            hostname:        { label: 'Hostname' },
            serial_no:       { label: 'Serial' },
            role:            { label: 'Role' },
            priority:        { label: 'Priority' },
            sync_status:     { label: 'Sync Status' },
            checksum_global: { label: 'Checksum (global)' },
            checksum_root:   { label: 'Checksum (root)' },
          },
          metrics: {
            cpu_usage:           this.metrics.cpu_usage,
            memory_used_percent: this.metrics.memory_used_percent,
            network_usage:       this.metrics.network_usage,
            sessions_total:      this.metrics.sessions_total,
            packet_rate:         this.metrics.packet_rate,
            data_rate:           this.metrics.data_rate,
            virus_events_total:  this.metrics.virus_events_total,
            ips_events_total:    this.metrics.ips_events_total,
          },
          totals: {
            total: {
              label: 'Total',
              tabs: {
                cpu: {
                  label: 'CPU %',
                  metrics: [
                    { ...this.metrics.cpu_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                  ],
                },
                memory: {
                  label: 'Memory %',
                  metrics: [
                    { ...this.metrics.memory_used_percent, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.write },
                  ],
                },
                sessions: {
                  label: 'Sessions',
                  metrics: [
                    { ...this.metrics.sessions_total, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.sessions },
                  ],
                },
                data_rate: {
                  label: 'Data',
                  metrics: [
                    { ...this.metrics.data_rate, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.generic },
                  ],
                },
                packet_rate: {
                  label: 'Packet',
                  metrics: [
                    { ...this.metrics.packet_rate, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.generic },
                  ],
                },
                network: {
                  label: 'Network Usage %',
                  metrics: [
                    { ...this.metrics.network_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.generic },
                  ],
                },
                security_events: {
                  label: 'Security Events',
                  metrics: [
                    { ...this.metrics.virus_events_total, type: CHART_TYPE.line, stacked: false, order: 0 },
                    { ...this.metrics.ips_events_total,   type: CHART_TYPE.line, stacked: false, order: 1 },
                  ],
                },
              },
            },
          },
          single: {
            cpu: {
              label: 'CPU %',
              metrics: [
                { ...this.metrics.cpu_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
              ],
            },
            memory: {
              label: 'Memory %',
              metrics: [
                { ...this.metrics.memory_used_percent, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.write },
              ],
            },
            sessions: {
              label: 'Sessions',
              metrics: [
                { ...this.metrics.sessions_total, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.sessions },
              ],
            },
            data_rate: {
              label: 'Data',
              metrics: [
                { ...this.metrics.data_rate, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.generic },
              ],
            },
            packet_rate: {
              label: 'Packet',
              metrics: [
                { ...this.metrics.packet_rate, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.generic },
              ],
            },
            network: {
              label: 'Network Usage %',
              metrics: [
                { ...this.metrics.network_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.generic },
              ],
            },
            security_events: {
              label: 'Security Events',
              metrics: [
                { ...this.metrics.virus_events_total, type: CHART_TYPE.line, stacked: false, order: 0 },
                { ...this.metrics.ips_events_total,   type: CHART_TYPE.line, stacked: false, order: 1 },
              ],
            },
          },
        },
        // NOTE: managedswitch + managedswitchport subsystems were removed
        // from the fortigate block as part of the FortiSwitch -> own hw_type
        // migration. The equivalent definitions now live under
        // Lan.technology.fortiswitch (subsystems 'device' + 'physical').
        // Historic rows in metrics_fortigate_managedswitch* are intentionally
        // orphaned -- no automatic migration -- and may be dropped by the
        // deploy script after upgrade.
        managedap: {
          label: 'FortiAP',
          configuration: {
            wtp_id:        { label: 'WTP ID' },
            ap_name:       { label: 'Name' },
            serial:        { label: 'Serial' },
            model:         { label: 'Model' },
            os_version:    { label: 'OS Version' },
            connection_state: { label: 'Connection' },
            radio_count:   { label: 'Radios', detection: true },
            channel_list:  { label: 'Channels' },
            channels:      { label: 'Radio IDs' },
            fortigate_uplink_iface: { label: 'FortiGate Interface' },
            connecting_from:        { label: 'AP IP' },
          },
          metrics: {
            cpu_usage:           this.metrics.cpu_usage,
            memory_free:         this.metrics.memory_free,
            memory_used_percent: this.metrics.memory_used_percent,
            radio_data_out:      this.metrics.radio_data_out,
            radio_data_in:       this.metrics.radio_data_in,
            radio_retries_out:   this.metrics.radio_retries_out,
            radio_discards_out:  this.metrics.radio_discards_out,
          },
          totals: {
            total: {
              label: 'Total',
              tabs: {
                cpu: {
                  label: 'CPU %',
                  metrics: [
                    { ...this.metrics.cpu_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.cpu.usage },
                  ],
                },
                mem_free: {
                  label: 'Memory %',
                  metrics: [
                    { ...this.metrics.memory_used_percent, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.memory.usedPercent },
                  ],
                },
                radio: {
                  label: 'Radio',
                  metrics: [
                    { ...this.metrics.radio_data_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                    { ...this.metrics.radio_data_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
                  ],
                },
                retries: {
                  label: 'Retries / Discards',
                  metrics: [
                    { ...this.metrics.radio_retries_out,  type: CHART_TYPE.line, stacked: false, order: 0 },
                    { ...this.metrics.radio_discards_out, type: CHART_TYPE.line, stacked: false, order: 1 },
                  ],
                },
              },
            },
          },
          single: {
            cpu: {
              label: 'CPU %',
              metrics: [
                { ...this.metrics.cpu_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.cpu.usage },
              ],
            },
            mem_free: {
              label: 'Memory %',
              metrics: [
                { ...this.metrics.memory_used_percent, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.memory.usedPercent },
              ],
            },
            radio: {
              label: 'Radio',
              metrics: [
                { ...this.metrics.radio_data_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                { ...this.metrics.radio_data_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
              ],
            },
            retries: {
              label: 'Retries / Discards',
              metrics: [
                { ...this.metrics.radio_retries_out,  type: CHART_TYPE.line, stacked: false, order: 0 },
                { ...this.metrics.radio_discards_out, type: CHART_TYPE.line, stacked: false, order: 1 },
              ],
            },
          },
        },
      },
    },
    // FortiSwitches are surfaced by the FortiGate microservice but live under
    // their own hw_type so the menu pipeline can treat each switch as a
    // top-level device (Summary / Data / Packet / ... / Port). They share the
    // parent FortiGate's hostcfg_id via HostcfgRelation -> CASCADE cleanup.
    fortiswitch: {
      label: 'FortiSwitch',
      subsystems: {
        device: {
          label: 'FortiSwitch',
          customLinks: true,
          healthStatus: true,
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
            // Device-level CPU/Memory from managed-switch/health, plotted against
            // the switch device item (non-aggregated).
            simpleGraphs: [
              { metric: 'cpu_usage', label: 'CPU' },
              { metric: 'memory_used_percent', label: 'Memory' },
            ],
            // One graph per metric (Cisco Summary layout). Metrics are aggregated
            // across fortiswitch/physical children.
            graphs: Lan.canonicalPortOverviewGraphs('physical'),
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
            os_version:             { label: 'OS Version' },
            state:                  { label: 'State' },
            connection_status:      { label: 'Connection' },
            port_count:             { label: 'Port Count', detection: true },
            max_poe_budget_watt:    { label: 'Max PoE Budget [W]', decimal: 2 },
            connecting_from:        { label: 'Connecting from' },
            join_time:              { label: 'Join time' },
            uptime:                 { label: 'Uptime' },
            fortilink_interface:    { label: 'FortiLink interface' },
          },
          metrics: Lan.deviceRollupMetrics(),
          totals: {},
          single: Lan.fortiswitchDeviceSingle(),
        },
        physical: {
          label: 'Port',
          aliases: true,
          configuration: {
            port_name:             { label: 'Port' },
            switch_serial:         { label: 'Serial' },
            link_status:           { label: 'Link status' },
            vlan:                  { label: 'VLAN' },
            duplex:                { label: 'Duplex' },
            speed_mbps:            { label: 'Speed [Mbps]', decimal: 0 },
            speed:                 { label: 'Speed', ...metricTypes.network_speed, decimal: 0 },
            poe_capable:           { label: 'PoE Capable' },
            poe_status:            { label: 'PoE Status' },
            poe_power_watt:        { label: 'PoE Power [W]', decimal: 2 },
            isl_peer_device:       { label: 'ISL peer device' },
            isl_peer_port:         { label: 'ISL peer port' },
            isl_trunk_name:        { label: 'ISL trunk' },
            fgt_peer_port:         { label: 'FortiGate peer port' },
            fgt_peer_device:       { label: 'FortiGate peer device' },
            is_fortilink_port:     { label: 'FortiLink uplink' },
            mclag:                 { label: 'MC-LAG' },
            mclag_icl:             { label: 'MC-LAG ICL' },
            operational_status:    { label: 'Operational status' },
            fortilink_port:        { label: 'FortiLink Port' },
            fortigate_uplink_port: { label: 'FortiGate Port' },
          },
          metrics: {
            bits_data_in:       this.metrics.bits_data_in,
            bits_data_out:      this.metrics.bits_data_out,
            data_in:            this.metrics.data_in,
            data_out:           this.metrics.data_out,
            utilization_in:     this.metrics.utilization_in,
            utilization_out:    this.metrics.utilization_out,
            power_usage:        this.metrics.power_usage,
            unicast_pkts_in:    this.metrics.unicast_pkts_in,
            unicast_pkts_out:   this.metrics.unicast_pkts_out,
            error_in:           this.metrics.error_in,
            error_out:          this.metrics.error_out,
            discards_in:        this.metrics.discards_in,
            discards_out:       this.metrics.discards_out,
            crc_errors:         this.metrics.crc_errors,
          },
          totals: {},
          single: Lan.canonicalPortSingle({ poe: true, flatPacket: true, crc: true }),
        },
      },
    },
  };
}
