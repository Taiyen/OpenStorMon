import { CHART_TYPE } from "@const/pageResponse.constants";
import { IStorageSubsystem, ITechnologyHwType } from "../../Classes";
import { metricTypes } from "../../Definitions";
import { Color } from "@const/color.constants";
import { lanMetrics } from './common/metrics';
import { f5LineTab, f5LbObject, f5TrafficTotals, f5PortSingle } from './common/helpers';

export const f5loadbalancer: ITechnologyHwType<IStorageSubsystem> = {
  label: 'F5 BIG-IP',
  subsystems: {
    device: {
      label: 'F5 BIG-IP',
      healthStatus: true,
      autoConfiguration: [
        'ip_address', 'hostname', 'model', 'platform_id', 'serial', 'version', 'build',
        'edition', 'ha_role', 'sysLocation', 'total_ports',
      ],
      configuration: {
        product: { label: 'Product' },
        title: { label: 'Package' },
        version: { label: 'Version', detection: true },
        build: { label: 'Build' },
        edition: { label: 'Edition' },
        hostname: { label: 'Hostname', detection: true },
        ip_address: { label: 'IP', detection: true },
        model: { label: 'Model' },
        serial: { label: 'Serial number' },
        platform_id: { label: 'Platform ID' },
        ha_role: { label: 'HA Role', detection: true },
        sysLocation: { label: 'Location' },
        total_ports: { label: 'Total ports', detection: true },
      },
      metrics: {
        cpu_usage: lanMetrics.cpu_usage,
        memory_used_percent: lanMetrics.memory_used_percent,
        memory_total: lanMetrics.memory_total,
        memory_used: lanMetrics.memory_used,
        memory_free: lanMetrics.memory_free,
        swap_used: lanMetrics.swap_used,
        swap_free: lanMetrics.swap_free,
        client_connections: lanMetrics.client_connections,
        client_connections_max: lanMetrics.client_connections_max,
        server_connections: lanMetrics.server_connections,
        server_connections_max: lanMetrics.server_connections_max,
        bits_data_in: lanMetrics.bits_data_in,
        bits_data_in_max: lanMetrics.bits_data_in_max,
        bits_data_out: lanMetrics.bits_data_out,
        bits_data_out_max: lanMetrics.bits_data_out_max,
        http_requests: lanMetrics.http_requests,
        http_requests_max: lanMetrics.http_requests_max,
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['model', 'platform_id', 'serial', 'product', 'version', 'build', 'edition', 'hostname', 'ha_role'] },
            'Network': { keys: ['ip_address'] },
            'Ports': { keys: ['total_ports'] },
          },
          healthStatus: true,
        },
        graphs: [
          {
            label: 'Data',
            partialMetrics: [
              { metric: 'bits_data_in', type: CHART_TYPE.line, stacked: false, order: 0 },
              { metric: 'bits_data_out', type: CHART_TYPE.line, stacked: false, order: 1 },
            ],
          },
          {
            label: 'CPU Usage',
            partialMetrics: [
              { metric: 'cpu_usage', type: CHART_TYPE.line, stacked: false, color: Color.metric.cpu.used },
            ],
          },
          {
            label: 'Memory Usage',
            partialMetrics: [
              { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false },
            ],
          },
          {
            label: 'Server Connections',
            partialMetrics: [
              { metric: 'server_connections', type: CHART_TYPE.line, stacked: false, color: Color.metric.used },
            ],
          },
          {
            label: 'Pool Connections',
            partialMetrics: [
              { metric: 'active_connections', type: CHART_TYPE.line, stacked: false },
            ],
            childSubsystem: 'pool',
          },
          {
            label: 'VLAN Data In',
            partialMetrics: [
              { metric: 'bits_data_in', type: CHART_TYPE.line, stacked: false },
            ],
            childSubsystem: 'vlan',
          },
        ],
        performanceTable: {
          label: 'Virtual Servers',
          subsystem: 'virtualserver',
          metrics: ['active_connections', 'connection_rate', 'bits_data_in', 'bits_data_out'],
        },
      },
      totals: {},
      single: {
        cpu: {
          label: 'CPU',
          metrics: [
            { ...lanMetrics.cpu_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.cpu.usage },
          ],
        },
        memory: {
          label: 'Memory',
          metrics: [
            { ...lanMetrics.memory_free, type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.memory.free },
            { ...lanMetrics.memory_used, type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.memory.used },
            { ...lanMetrics.memory_total, type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.memory.total },
          ],
        },
        memory_percent: {
          label: 'Memory %',
          metrics: [
            { ...lanMetrics.memory_used_percent, type: CHART_TYPE.line, stacked: false, order: 0 },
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
        cpu_usage: lanMetrics.cpu_usage,
        cpu_user: lanMetrics.cpu_user,
        cpu_system: lanMetrics.cpu_system,
        cpu_idle: lanMetrics.cpu_idle,
      },
      totals: {
        total: {
          label: 'Totals',
          tabs: {
            usage: f5LineTab('CPU %', { ...lanMetrics.cpu_usage, color: Color.fortinet.cpu.usage }),
          },
        },
      },
      single: {
        cpu: {
          label: 'CPU %',
          metrics: [
            { ...lanMetrics.cpu_system, label: 'System', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.fortinet.cpu.system },
            { ...lanMetrics.cpu_user, label: 'User', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.fortinet.cpu.user },
            { ...lanMetrics.cpu_idle, label: 'Idle', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.fortinet.cpu.idle },
          ],
        },
      },
    },
    // LTM nodes, pools, pool members and virtual servers for now - more
    // F5 subsystems would get their own entry here, following this shape.
    node: {
      label: 'Node',
      configuration: {
        full_path: { label: 'Full path' },
        address: { label: 'Address' },
        monitor_status: { label: 'Monitor Status', detection: true },
        enabled_state: { label: 'Enabled State', detection: true },
        connection_limit: { label: 'Connection Limit' },
        dynamic_ratio: { label: 'Dynamic Ratio' },
        monitor: { label: 'Monitor' },
        ratio: { label: 'Ratio' },
      },
      metrics: {
        active_connections: lanMetrics.f5_active_connections,
        max_connections: lanMetrics.f5_max_connections,
        connection_rate: lanMetrics.connection_rate,
        bits_data_in: lanMetrics.bits_data_in,
        bits_data_out: lanMetrics.bits_data_out,
        pkts_in: lanMetrics.pkts_in,
        pkts_out: lanMetrics.pkts_out,
      },
      ...f5LbObject({ packets: true }),
    },
    pool: {
      label: 'Pool',
      configuration: {
        full_path: { label: 'Full path' },
        load_balancing_mode: { label: 'Load Balancing Mode' },
        monitor: { label: 'Monitor' },
        allow_nat: { label: 'Allow NAT' },
        allow_snat: { label: 'Allow SNAT' },
        min_active_members: { label: 'Min Active Members' },
        service_down_action: { label: 'Service Down Action' },
        slow_ramp_time: { label: 'Slow Ramp Time' },
      },
      metrics: {
        active_connections: lanMetrics.f5_active_connections,
        max_connections: lanMetrics.f5_max_connections,
        active_members: lanMetrics.active_members,
        available_members: lanMetrics.available_members,
        total_members: lanMetrics.total_members,
        connection_rate: lanMetrics.connection_rate,
        bits_data_in: lanMetrics.bits_data_in,
        bits_data_out: lanMetrics.bits_data_out,
        pkts_in: lanMetrics.pkts_in,
        pkts_out: lanMetrics.pkts_out,
      },
      ...f5LbObject({ packets: true, members: true }),
    },
    // Flat, direct child of the device (not nested under its pool - see
    // PoolMemberProcessor doc comment for why). `pool_name` config
    // property carries the association instead.
    poolmember: {
      label: 'Pool Member',
      configuration: {
        full_path: { label: 'Full path' },
        pool_name: { label: 'Pool' },
        node_name: { label: 'Node' },
        address: { label: 'Address' },
        port: { label: 'Port' },
        connection_limit: { label: 'Connection Limit' },
        dynamic_ratio: { label: 'Dynamic Ratio' },
        ephemeral: { label: 'Ephemeral' },
        logging: { label: 'Logging' },
        monitor: { label: 'Monitor' },
        priority_group: { label: 'Priority Group' },
        ratio: { label: 'Ratio' },
        session: { label: 'Session' },
        state: { label: 'State' },
      },
      metrics: {
        active_connections: lanMetrics.f5_active_connections,
        max_connections: lanMetrics.f5_max_connections,
        connection_rate: lanMetrics.connection_rate,
        bits_data_in: lanMetrics.bits_data_in,
        bits_data_out: lanMetrics.bits_data_out,
      },
      ...f5LbObject({}),
    },
    virtualserver: {
      label: 'Virtual Server',
      configuration: {
        full_path: { label: 'Full path' },
        destination: { label: 'Destination' },
        pool: { label: 'Pool' },
        ip_protocol: { label: 'IP Protocol' },
        enabled: { label: 'Enabled' },
        mask: { label: 'Mask' },
        source: { label: 'Source' },
        source_address_translation: { label: 'Source Address Translation' },
        translate_address: { label: 'Translate Address' },
        translate_port: { label: 'Translate Port' },
        connection_limit: { label: 'Connection Limit' },
        vs_index: { label: 'VS Index' },
        sync_cookie_status: { label: 'SYN Cookie Status' },
        vlans_mode: { label: 'VLAN Restriction' },
        vlans: { label: 'VLANs' },
      },
      metrics: {
        active_connections: lanMetrics.f5_active_connections,
        max_connections: lanMetrics.f5_max_connections,
        connection_rate: lanMetrics.connection_rate,
        bits_data_in: lanMetrics.bits_data_in,
        bits_data_out: lanMetrics.bits_data_out,
        pkts_in: lanMetrics.pkts_in,
        pkts_out: lanMetrics.pkts_out,
        conn_duration_min: lanMetrics.conn_duration_min,
        conn_duration_max: lanMetrics.conn_duration_max,
        conn_duration_mean: lanMetrics.conn_duration_mean,
      },
      ...f5LbObject({ packets: true, duration: true }),
    },
    // Config-only: no stats endpoint exists for ltm/virtual-address, so
    // no metrics/totals/single charts - just Configuration display.
    virtualaddress: {
      label: 'Virtual Address',
      configuration: {
        full_path: { label: 'Full path' },
        address: { label: 'Address' },
        mask: { label: 'Mask' },
        arp: { label: 'ARP' },
        icmp_echo: { label: 'ICMP Echo' },
        route_advertisement: { label: 'Route Advertisement' },
        floating: { label: 'Floating' },
        connection_limit: { label: 'Connection Limit' },
        traffic_group: { label: 'Traffic Group' },
        enabled: { label: 'Enabled' },
        auto_delete: { label: 'Auto Delete' },
      },
      metrics: {},
      totals: {},
      single: {},
    },
    // Physical ports, LACP trunks (Port Channel) and VLANs. F5 self-IPs
    // (/mgmt/tm/net/self) have no independent traffic counters and no
    // link/down state of their own, so they're folded into the vlan
    // subsystem's `self_ips` config field instead of getting their own
    // subsystem - see F5Vlan doc comment in the microservice Types.ts.
    physical: {
      label: 'Port',
      aliases: true,
      configuration: {
        alias:      { label: 'Alias' },
        mac_address: { label: 'MAC address' },
        mtu: { label: 'MTU', detection: true },
        media: { label: 'Media' },
        speed: { label: 'Speed', ...metricTypes.network_speed, decimal: 0, detection: true },
        duplex: { label: 'Duplex', detection: true },
        admin_status: { label: 'Admin status', detection: true },
        operational_status: { label: 'Operational status', detection: true },
        lldp: { label: 'LLDP' },
        stp: { label: 'STP' },
        trunk_name: { label: 'Trunk' },
      },
      metrics: {
        bits_data_in: lanMetrics.bits_data_in,
        bits_data_out: lanMetrics.bits_data_out,
        data_in: lanMetrics.data_in,
        data_out: lanMetrics.data_out,
        utilization_in: lanMetrics.utilization_in,
        utilization_out: lanMetrics.utilization_out,
        unicast_pkts_in: lanMetrics.unicast_pkts_in,
        unicast_pkts_out: lanMetrics.unicast_pkts_out,
        errors: lanMetrics.errors,
        discards: lanMetrics.discards,
      },
      totals: f5TrafficTotals({ utilization: true, packets: true, errors: true }),
      single: f5PortSingle({ utilization: true, packets: true, errors: true }),
    },
    portchannel: {
      label: 'Port Channel',
      aliases: true,
      configuration: {
        alias:   { label: 'Alias' },
        members: { label: 'Members', detection: true },
        lacp: { label: 'LACP' },
        lacp_mode: { label: 'LACP Mode', detection: true },
        distribution_hash: { label: 'Distribution Hash' },
        working_member_count: { label: 'Working Members' },
      },
      metrics: {
        bits_data_in: lanMetrics.bits_data_in,
        bits_data_out: lanMetrics.bits_data_out,
        data_in: lanMetrics.data_in,
        data_out: lanMetrics.data_out,
        utilization_in: lanMetrics.utilization_in,
        utilization_out: lanMetrics.utilization_out,
        unicast_pkts_in: lanMetrics.unicast_pkts_in,
        unicast_pkts_out: lanMetrics.unicast_pkts_out,
      },
      totals: f5TrafficTotals({ utilization: true, packets: true }),
      single: f5PortSingle({ utilization: true, packets: true }),
    },
    vlan: {
      label: 'VLAN',
      aliases: true,
      configuration: {
        full_path: { label: 'Full path' },
        alias:      { label: 'Alias' },
        vlan_id: { label: 'VLAN ID', detection: true },
        mtu: { label: 'MTU', detection: true },
        interfaces: { label: 'Interfaces' },
        self_ips: { label: 'Self IPs' },
      },
      metrics: {
        bits_data_in: lanMetrics.bits_data_in,
        bits_data_out: lanMetrics.bits_data_out,
        data_in: lanMetrics.data_in,
        data_out: lanMetrics.data_out,
      },
      totals: f5TrafficTotals({}),
      single: f5PortSingle({}),
    },
  },
};
