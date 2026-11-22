import { CHART_TYPE } from "@const/pageResponse.constants";
import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";
import { IStorageSubsystem, ITechnologyHwType } from "../../Classes";
import { metricTypes } from "../../Definitions";
import { Color } from "@const/color.constants";
import { lanMetrics } from './common/metrics';
import { paloaltoTrafficTotals, paloaltoPortSingle, paloaltoLineTotal } from './common/helpers';

export const paloalto: ITechnologyHwType<IStorageSubsystem> = {
  label: 'Palo Alto Firewall',
  subsystems: {
    device: {
      label: 'Device',
      pingable: true,
      customLinks: true,
      healthStatus: true,
      autoConfiguration: [
        'ip_address', 'model', 'firmware_version', 'uptime', 'serial',
        'ha_mode', 'total_interfaces', 'total_vsys',
        'active_ipsec_tunnels', 'total_ipsec_tunnels',
      ],
      overview: {
        sectionsOrder: ['configuration', 'healthStatus'],
        sections: {
          configuration: {
            'System': {
              keys: [
                'model', 'firmware_version', 'serial', 'hostname',
                'family', 'operational_mode', 'uptime',
              ],
            },
            'Network': {
              keys: ['ip_address', 'netmask', 'default_gateway', 'mac_address'],
            },
          },
          healthStatus: true,
        },
        simpleGraphs: [
          { metric: 'dataplane_cpu_usage', label: 'Dataplane CPU %' },
          { metric: 'management_cpu_usage', label: 'Management CPU %' },
          { metric: 'memory_used_percent', label: 'Management Memory %' },
          { metric: 'packet_buffer_used_percent', label: 'Packet Buffer %' },
          { metric: 'sessions_total', label: 'Active Sessions' },
          { metric: 'sessions_used_percent', label: 'Sessions Used %' },
          { metric: 'ipsec_active_tunnels', label: 'Active IPsec Tunnels' },
          { metric: 'nat_used_percent', label: 'NAT Pool Used %' },
          { metric: 'logging_disk_used_percent', label: 'Logging Disk Used %' },
          { metric: 'globalprotect_used_percent', label: 'GlobalProtect Used %' },
        ],
        graphs: [
          {
            label: 'Session Setup Rate',
            partialMetrics: [
              { metric: 'setup_rate', type: CHART_TYPE.line, stacked: false },
            ],
            skipNull: true,
          },
          {
            label: 'Interface Data [b/s]',
            partialMetrics: [
              { metric: 'bits_data_in', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
              { metric: 'bits_data_out', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
            ],
            skipNull: true,
          },
        ],
        performanceTable: {
          label: 'Interfaces',
          subsystem: 'physical',
          metrics: [
            'bits_data_in', 'bits_data_out',
            'utilization_in', 'utilization_out',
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
            { ...lanMetrics.dataplane_cpu_usage, type: CHART_TYPE.line, stacked: false, order: 0 },
            { ...lanMetrics.management_cpu_usage, type: CHART_TYPE.line, stacked: false, order: 1 },
          ],
        },
        memory: {
          label: 'Memory',
          metrics: [
            { ...lanMetrics.memory_used_percent, type: CHART_TYPE.line, stacked: false, order: 0 },
          ],
        },
        packet_buffer: {
          label: 'Packet Buffer',
          metrics: [
            { ...lanMetrics.packet_buffer_used_percent, type: CHART_TYPE.line, stacked: false, order: 0 },
          ],
        },
        traffic_health: {
          label: 'Traffic Health',
          subTabs: [
            {
              label: 'Total', tabId: 'paloalto-traffic-health-total', metrics: [
                { ...lanMetrics.packets_dropped, label: 'Drops', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.total },
              ],
            },
            {
              label: 'Category', tabId: 'paloalto-traffic-health-category', metrics: [
                { ...lanMetrics.firewall_drops, label: 'Firewall', type: CHART_TYPE.line, stacked: false, order: 0 },
                { ...lanMetrics.flow_drops, label: 'Flow', type: CHART_TYPE.line, stacked: false, order: 1 },
                { ...lanMetrics.resource_drops, label: 'Resource', type: CHART_TYPE.line, stacked: false, order: 2 },
                { ...lanMetrics.other_drops, label: 'Other', type: CHART_TYPE.line, stacked: false, order: 3 },
              ],
            },
          ],
        },
        policy: {
          label: 'Policy',
          subTabs: [
            {
              label: 'Rules', tabId: 'paloalto-policy-rules', metrics: [
                { ...lanMetrics.policy_rules_total, label: 'Total', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.total },
                { ...lanMetrics.policy_rules_unused, label: 'Unused', type: CHART_TYPE.line, stacked: false, order: 1 },
              ],
            },
            {
              label: 'Hits', tabId: 'paloalto-policy-hits', metrics: [
                { ...lanMetrics.policy_hit_rate, label: 'Hits', type: CHART_TYPE.line, stacked: false, order: 0 },
              ],
            },
          ],
        },
        configuration_changes: {
          label: 'Detected Inventory Change',
          metrics: [
            { ...lanMetrics.configuration_change_events, label: 'Change', type: CHART_TYPE.line, stacked: false, order: 0 },
          ],
        },
        sessions: {
          label: 'Session',
          subTabs: [
            {
              label: 'Total',
              tabId: 'sessions-capacity',
              metrics: [
                { ...lanMetrics.sessions_total, label: 'Active', type: CHART_TYPE.area, stacked: false, order: 0, color: Color.metric.usedArea },
                { ...lanMetrics.sessions_max, label: 'Capacity', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.total },
              ],
            },
            {
              label: 'Percent',
              tabId: 'sessions-used-percent',
              metrics: [
                { ...lanMetrics.sessions_used_percent, label: 'Used', type: CHART_TYPE.line, stacked: false, order: 0 },
              ],
            },
            {
              label: 'Protocol',
              tabId: 'sessions-protocol',
              metrics: [
                { ...lanMetrics.sessions_tcp, label: 'TCP', type: CHART_TYPE.area, stacked: true, order: 0 },
                { ...lanMetrics.sessions_udp, label: 'UDP', type: CHART_TYPE.area, stacked: true, order: 1 },
                { ...lanMetrics.sessions_icmp, label: 'ICMP', type: CHART_TYPE.area, stacked: true, order: 2 },
              ],
            },
            {
              label: 'Setup Rate',
              tabId: 'sessions-setup-rate',
              metrics: [
                { ...lanMetrics.setup_rate, label: 'Connections', type: CHART_TYPE.line, stacked: false, order: 0 },
              ],
            },
            {
              label: 'Throughput',
              tabId: 'sessions-throughput',
              metrics: [
                { ...lanMetrics.session_throughput_bits, label: 'Throughput', type: CHART_TYPE.line, stacked: false, order: 0 },
              ],
            },
            {
              label: 'Packet Rate',
              tabId: 'sessions-packet-rate',
              metrics: [
                { ...lanMetrics.session_packet_rate, label: 'Packet Rate', type: CHART_TYPE.line, stacked: false, order: 0 },
              ],
            },
            {
              label: 'Decryption',
              tabId: 'sessions-decryption',
              metrics: [
                { ...lanMetrics.sessions_decrypted, label: 'Decrypted', type: CHART_TYPE.line, stacked: false, order: 0 },
              ],
            },
            {
              label: 'SSL Proxy',
              tabId: 'sessions-ssl-proxy',
              metrics: [
                { ...lanMetrics.sessions_ssl_proxy, label: 'SSL Proxy', type: CHART_TYPE.line, stacked: false, order: 0 },
              ],
            },
          ],
        },
        content_freshness: {
          label: 'Content Freshness',
          metrics: [
            { ...lanMetrics.app_content_age_days, label: 'Applications', type: CHART_TYPE.line, stacked: false, order: 0 },
            { ...lanMetrics.threat_content_age_days, label: 'Threats', type: CHART_TYPE.line, stacked: false, order: 1 },
          ],
        },
        vpn: {
          label: 'VPN',
          subTabs: [
            {
              label: 'IPsec', tabId: 'paloalto-vpn-ipsec', metrics: [
                { ...lanMetrics.ipsec_active_tunnels, ...metricTypes.load, label: 'Active', unitLabel: 'tunnels', shortcut: 'tunnels', defaultPrecision: 0, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary },
                { ...lanMetrics.ipsec_tunnels, ...metricTypes.load, label: 'Total', unitLabel: 'tunnels', shortcut: 'tunnels', defaultPrecision: 0, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.total },
              ],
            },
            {
              label: 'IKE', tabId: 'paloalto-vpn-ike', metrics: [
                { ...lanMetrics.ike_active_tunnels, ...metricTypes.load, label: 'Active', unitLabel: 'tunnels', shortcut: 'tunnels', defaultPrecision: 0, type: CHART_TYPE.line, stacked: false, order: 0 },
              ],
            },
          ],
        },
        routing: {
          label: 'Routing',
          subTabs: [
            {
              label: 'Route', tabId: 'paloalto-routing-route', metrics: [
                { ...lanMetrics.routes_active, label: 'Active', type: CHART_TYPE.line, stacked: false, order: 0 },
                { ...lanMetrics.routes_total, label: 'Total', type: CHART_TYPE.line, stacked: false, order: 1 },
              ],
            },
            {
              label: 'Protocol', tabId: 'paloalto-routing-protocol', metrics: [
                { ...lanMetrics.routes_connected, label: 'Connected', type: CHART_TYPE.line, stacked: false, order: 0 },
                { ...lanMetrics.routes_static, label: 'Static', type: CHART_TYPE.line, stacked: false, order: 1 },
                { ...lanMetrics.routes_bgp, label: 'BGP', type: CHART_TYPE.line, stacked: false, order: 2 },
                { ...lanMetrics.routes_ospf, label: 'OSPF', type: CHART_TYPE.line, stacked: false, order: 3 },
              ],
            },
          ],
        },
        nat: {
          label: 'NAT',
          metrics: [{ ...lanMetrics.nat_used_percent, label: 'Pool Used', type: CHART_TYPE.line, stacked: false, order: 0 }],
        },
        logging: {
          label: 'Logging',
          subTabs: [
            {
              label: 'Rate',
              tabId: 'logging-rate',
              metrics: [{ ...lanMetrics.logging_rate, label: 'Total', type: CHART_TYPE.line, stacked: false, order: 0 }],
            },
            {
              label: 'Disk Usage',
              tabId: 'logging-disk-utilization',
              metrics: [{ ...lanMetrics.logging_disk_used_percent, label: 'Used', type: CHART_TYPE.line, stacked: false, order: 0 }],
            },
            {
              label: 'Queue',
              tabId: 'logging-queue',
              metrics: [{ ...lanMetrics.logging_queue_depth, label: 'Depth', type: CHART_TYPE.line, stacked: false, order: 0 }],
            },
            {
              label: 'Latency',
              tabId: 'logging-latency',
              metrics: [{ ...lanMetrics.logging_forwarding_latency_ms, label: 'Forwarding', type: CHART_TYPE.line, stacked: false, order: 0 }],
            },
            {
              label: 'Failure', tabId: 'logging-failures', metrics: [
                { ...lanMetrics.logging_forwarding_failures, label: 'Forwarding', type: CHART_TYPE.line, stacked: false, order: 0 },
                { ...lanMetrics.logging_dropped, label: 'Dropped', type: CHART_TYPE.line, stacked: false, order: 1 },
              ],
            },
            {
              label: 'By Type', tabId: 'logging-by-type', metrics: [
                { ...lanMetrics.logging_traffic_rate, label: 'Traffic', type: CHART_TYPE.area, stacked: true, order: 0 },
                { ...lanMetrics.logging_threat_rate, label: 'Threat', type: CHART_TYPE.area, stacked: true, order: 1 },
                { ...lanMetrics.logging_system_rate, label: 'System', type: CHART_TYPE.area, stacked: true, order: 2 },
                { ...lanMetrics.logging_config_rate, label: 'Configuration', type: CHART_TYPE.area, stacked: true, order: 3 },
              ],
            },
          ],
        },
        globalprotect: {
          label: 'GlobalProtect',
          subTabs: [
            {
              label: 'Tunnel',
              tabId: 'globalprotect-tunnels',
              metrics: [
                { ...lanMetrics.globalprotect_active_tunnels, label: 'Active', type: CHART_TYPE.area, stacked: false, order: 0, color: Color.metric.usedArea },
                { ...lanMetrics.globalprotect_max_tunnels, label: 'Capacity', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.total },
              ],
            },
            {
              label: 'Used %',
              tabId: 'globalprotect-capacity-used',
              metrics: [{ ...lanMetrics.globalprotect_used_percent, label: 'Used %', type: CHART_TYPE.line, stacked: false, order: 0 }],
            },
          ],
        },
      },
      metrics: {
        management_cpu_usage: lanMetrics.management_cpu_usage,
        memory_used_percent: lanMetrics.memory_used_percent,
        dataplane_cpu_usage: lanMetrics.dataplane_cpu_usage,
        packet_buffer_used_percent: lanMetrics.packet_buffer_used_percent,
        sessions_total: lanMetrics.sessions_total,
        sessions_max: lanMetrics.sessions_max,
        sessions_used_percent: lanMetrics.sessions_used_percent,
        sessions_tcp: lanMetrics.sessions_tcp,
        sessions_udp: lanMetrics.sessions_udp,
        sessions_icmp: lanMetrics.sessions_icmp,
        setup_rate: lanMetrics.setup_rate,
        session_packet_rate: lanMetrics.session_packet_rate,
        session_throughput_bits: lanMetrics.session_throughput_bits,
        sessions_ssl_proxy: lanMetrics.sessions_ssl_proxy,
        sessions_decrypted: lanMetrics.sessions_decrypted,
        app_content_age_days: lanMetrics.app_content_age_days,
        threat_content_age_days: lanMetrics.threat_content_age_days,
        ipsec_tunnels: { ...lanMetrics.ipsec_tunnels, ...metricTypes.load, unitLabel: 'tunnels', shortcut: 'tunnels', defaultPrecision: 0 },
        ipsec_active_tunnels: { ...lanMetrics.ipsec_active_tunnels, ...metricTypes.load, unitLabel: 'tunnels', shortcut: 'tunnels', defaultPrecision: 0 },
        ike_active_tunnels: { ...lanMetrics.ike_active_tunnels, ...metricTypes.load, label: 'Active IKE Tunnels', unitLabel: 'tunnels', shortcut: 'tunnels', defaultPrecision: 0 },
        routes_total: lanMetrics.routes_total,
        routes_active: lanMetrics.routes_active,
        routes_connected: lanMetrics.routes_connected,
        routes_static: lanMetrics.routes_static,
        routes_bgp: lanMetrics.routes_bgp,
        routes_ospf: lanMetrics.routes_ospf,
        nat_used_percent: lanMetrics.nat_used_percent,
        policy_rules_total: lanMetrics.policy_rules_total,
        policy_rules_unused: lanMetrics.policy_rules_unused,
        policy_hit_rate: lanMetrics.policy_hit_rate,
        logging_disk_used_percent: lanMetrics.logging_disk_used_percent,
        logging_rate: lanMetrics.logging_rate,
        logging_queue_depth: lanMetrics.logging_queue_depth,
        logging_forwarding_failures: lanMetrics.logging_forwarding_failures,
        logging_dropped: lanMetrics.logging_dropped,
        logging_forwarding_latency_ms: lanMetrics.logging_forwarding_latency_ms,
        logging_traffic_rate: lanMetrics.logging_traffic_rate,
        logging_threat_rate: lanMetrics.logging_threat_rate,
        logging_system_rate: lanMetrics.logging_system_rate,
        logging_config_rate: lanMetrics.logging_config_rate,
        globalprotect_active_tunnels: lanMetrics.globalprotect_active_tunnels,
        globalprotect_max_tunnels: lanMetrics.globalprotect_max_tunnels,
        globalprotect_used_percent: lanMetrics.globalprotect_used_percent,
        packets_dropped: lanMetrics.packets_dropped,
        firewall_drops: lanMetrics.firewall_drops,
        flow_drops: lanMetrics.flow_drops,
        resource_drops: lanMetrics.resource_drops,
        other_drops: lanMetrics.other_drops,
        configuration_changes_total: lanMetrics.configuration_changes_total,
        configuration_change_events: lanMetrics.configuration_change_events,
        bits_data_in: lanMetrics.bits_data_in,
        bits_data_out: lanMetrics.bits_data_out,
        data_in: lanMetrics.data_in,
        data_out: lanMetrics.data_out,
        unicast_pkts_in: lanMetrics.unicast_pkts_in,
        unicast_pkts_out: lanMetrics.unicast_pkts_out,
        error_in: lanMetrics.error_in,
        error_out: lanMetrics.error_out,
      },
      configuration: {
        hostname: { label: 'Hostname', detection: true },
        device_name:       { label: 'Device name' },
        model:             { label: 'Model' },
        family:            { label: 'Family' },
        serial:            { label: 'Serial' },
        firmware_version:  { label: 'PAN-OS version', detection: true },
        app_version:       { label: 'Applications version' },
        app_release_date:  { label: 'Applications release date' },
        app_content_age_days: { label: 'Applications content age (days)' },
        threat_version:    { label: 'Threats version' },
        threat_release_date: { label: 'Threats release date' },
        threat_content_age_days: { label: 'Threat content age (days)' },
        antivirus_version: { label: 'Antivirus version' },
        antivirus_release_date: { label: 'Antivirus release date' },
        wildfire_version: { label: 'WildFire version' },
        wildfire_release_date: { label: 'WildFire release date' },
        url_filtering_version: { label: 'URL filtering version' },
        globalprotect_client_version: { label: 'GlobalProtect client package' },
        device_certificate_status: { label: 'Device certificate' },
        advanced_routing: { label: 'Advanced routing' },
        platform_family: { label: 'Platform family' },
        vm_license: { label: 'VM license' },
        vm_capacity_tier: { label: 'VM capacity tier' },
        vm_cores: { label: 'VM cores' },
        vm_memory: { label: 'VM memory' },
        ip_address: { label: 'Management IP', detection: true },
        netmask:           { label: 'Netmask' },
        default_gateway:   { label: 'Default gateway' },
        mac_address:       { label: 'Management MAC' },
        uptime:            { label: 'Uptime' },
        multi_vsys: { label: 'Multi-VSYS' },
        operational_mode: { label: 'Operational mode', detection: true },
        ha_mode:            { label: 'HA mode', detection: true },
        ha_group_id:        { label: 'HA group' },
        total_interfaces:   { label: 'Interfaces', detection: true },
        total_vsys:         { label: 'VSYS', detection: true },
        total_zones:        { label: 'Zones', detection: true },
        total_virtual_routers: { label: 'Virtual routers', detection: true },
        total_ipsec_tunnels: { label: 'IPsec tunnels', detection: true },
        active_ipsec_tunnels: { label: 'Active IPsec tunnels', detection: true },
        rest_api_version:   { label: 'REST API version' },
        rest_inventory_collected_at: {
          label: 'REST inventory collected at',
          type: 'number',
          unit: UNIT.timestamp,
          shortcut: SHORTCUT[UNIT.timestamp],
        },
        detected_inventory_changes: { label: 'Detected inventory changes' },
        last_detected_inventory_change: {
          label: 'Last detected inventory change',
          type: 'number',
          unit: UNIT.timestamp,
          shortcut: SHORTCUT[UNIT.timestamp],
        },
        licenses: { label: 'Licenses', detection: true },
        license_names: { label: 'License names' },
        certificates: { label: 'Certificates', detection: true },
        certificate_names: { label: 'Certificate names' },
        hardware_sensors: { label: 'Hardware sensors' },
        hardware_faults: { label: 'Hardware faults' },
        routes_total: { label: 'Routes' },
        routes_active: { label: 'Active routes' },
        routes_connected: { label: 'Connected routes' },
        routes_static: { label: 'Static routes' },
        routes_bgp: { label: 'BGP routes' },
        routes_ospf: { label: 'OSPF routes' },
        nat_pools: { label: 'NAT pools' },
        policy_rules: { label: 'Security rules', type: 'number' },
        policy_rules_unused: { label: 'Unused security rules', type: 'number' },
        logging_forwarding_status: { label: 'Log forwarding' },
        ha_links: { label: 'HA links' },
        ha_link_monitoring: { label: 'HA link monitoring' },
        ha_path_monitoring: { label: 'HA path monitoring' },
        ha_state_synchronization: { label: 'HA state synchronization', detection: true },
        globalprotect_gateways: { label: 'GlobalProtect gateways' },
        globalprotect_gateway_names: { label: 'GlobalProtect gateway names' },
      },
    },
    vsys: {
      label: 'VSYS',
      configuration: {
        name: { label: 'Name' },
        display_name: { label: 'Display name' },
        imported_interfaces: { label: 'Imported interfaces' },
      },
      totals: paloaltoTrafficTotals(),
      single: { ...paloaltoPortSingle({ omitUtilization: true }) },
      metrics: {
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
    },
    physical: {
      label: 'Ethernet Interface',
      aliases: true,
      healthStatus: true,
      configuration: {
        vsys: { label: 'VSYS' },
        zone: { label: 'Zone' },
        virtual_router: { label: 'Virtual router' },
        type: { label: 'Type' },
        operational_status: { label: 'Operational status', detection: true },
        admin_status: { label: 'Admin status', detection: true },
        speed: { label: 'Speed', ...metricTypes.network_speed, decimal: 0, detection: true },
        duplex: { label: 'Duplex', detection: true },
        mac_address: { label: 'MAC address' },
        ip_address: { label: 'IP address' },
        mtu: { label: 'MTU', detection: true },
        comment: { label: 'Comment' },
        parent_interface: { label: 'Parent interface' },
        aggregate_group: { label: 'Aggregate group' },
      },
      totals: paloaltoTrafficTotals({ utilization: true }),
      single: { ...paloaltoPortSingle() },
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
      },
    },
    portchannel: {
      label: 'Aggregate Ethernet',
      aliases: true,
      healthStatus: true,
      configuration: {
        vsys: { label: 'VSYS' }, zone: { label: 'Zone' }, type: { label: 'Type' },
        virtual_router: { label: 'Virtual router' }, mtu: { label: 'MTU', detection: true }, comment: { label: 'Comment' },
        parent_interface: { label: 'Parent interface' },
        operational_status: { label: 'Operational status', detection: true }, speed: { label: 'Speed', ...metricTypes.network_speed, detection: true },
        duplex: { label: 'Duplex', detection: true }, mac_address: { label: 'MAC address' }, ip_address: { label: 'IP address' },
      },
      totals: paloaltoTrafficTotals({ utilization: true }),
      single: { ...paloaltoPortSingle() },
    },
    vlan: {
      label: 'VLAN Interface',
      aliases: true,
      healthStatus: true,
      configuration: {
        vsys: { label: 'VSYS' }, zone: { label: 'Zone' }, type: { label: 'Type' },
        vlan_tag: { label: 'VLAN tag' }, subinterface_id: { label: 'Subinterface ID' },
        virtual_router: { label: 'Virtual router' }, mtu: { label: 'MTU', detection: true }, comment: { label: 'Comment' },
        parent_interface: { label: 'Parent interface' },
        operational_status: { label: 'Operational status', detection: true }, configured_link_state: { label: 'Configured link state', detection: true },
        speed: { label: 'Speed', ...metricTypes.network_speed, detection: true }, duplex: { label: 'Duplex', detection: true },
        mac_address: { label: 'MAC address' }, ip_address: { label: 'IPv4 address' },
        ipv6_address: { label: 'IPv6 address' }, ipv4_assignment: { label: 'IPv4 assignment' },
        netflow_profile: { label: 'NetFlow profile' }, management_profile: { label: 'Management profile' },
        sdwan_enabled: { label: 'SD-WAN' },
      },
      totals: paloaltoTrafficTotals({ utilization: true }),
      single: { ...paloaltoPortSingle() },
    },
    tunnel: {
      label: 'Tunnel Interface',
      aliases: true,
      healthStatus: true,
      configuration: {
        vsys: { label: 'VSYS' }, zone: { label: 'Zone' }, type: { label: 'Type' },
        virtual_router: { label: 'Virtual router' }, mtu: { label: 'MTU', detection: true }, comment: { label: 'Comment' },
        parent_interface: { label: 'Parent interface' },
        operational_status: { label: 'Operational status', detection: true }, speed: { label: 'Speed', ...metricTypes.network_speed, detection: true },
        duplex: { label: 'Duplex', detection: true }, mac_address: { label: 'MAC address' }, ip_address: { label: 'IP address' },
      },
      totals: paloaltoTrafficTotals(),
      single: { ...paloaltoPortSingle({ omitUtilization: true }) },
    },
    vpntunnel: {
      label: 'VPN Tunnel',
      healthStatus: true,
      configuration: {
        vsys: { label: 'VSYS' },
        name: { label: 'Tunnel' },
        tunnel_status: { label: 'Status', detection: true },
        tunnel_interface: { label: 'Tunnel interface' },
        remote_gateway: { label: 'Remote gateway' },
        encapsulation: { label: 'Encapsulation' },
        ike_gateway: { label: 'IKE gateway' },
        ike_version: { label: 'IKE version' },
        local_interface: { label: 'Local interface' },
        sa_uptime: { label: 'SA uptime' },
        last_success: { label: 'Last successful connection' },
        time_since_last_success: { label: 'Time since last successful connection' },
      },
      metrics: {
        ipsec_tx_bits: lanMetrics.ipsec_tx_bits,
        ipsec_rx_bits: lanMetrics.ipsec_rx_bits,
        ipsec_tx_packets: lanMetrics.ipsec_tx_packets,
        ipsec_rx_packets: lanMetrics.ipsec_rx_packets,
        ipsec_rekeys: lanMetrics.ipsec_rekeys,
        ipsec_errors: lanMetrics.ipsec_errors,
        ipsec_drops: lanMetrics.ipsec_drops,
      },
      totals: {
        total: {
          label: 'Totals',
          tabs: {
            throughput: {
              label: 'Throughput',
              metrics: [
                { ...lanMetrics.ipsec_rx_bits, label: 'In', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                { ...lanMetrics.ipsec_tx_bits, label: 'Out', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
              ],
            },
            packet: {
              label: 'Packet',
              metrics: [
                { ...lanMetrics.ipsec_rx_packets, label: 'In', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                { ...lanMetrics.ipsec_tx_packets, label: 'Out', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
              ],
            },
          },
        },
      },
      single: {
        throughput: {
          label: 'Throughput',
          metrics: [
            { ...lanMetrics.ipsec_rx_bits, label: 'In', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
            { ...lanMetrics.ipsec_tx_bits, label: 'Out', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
          ],
        },
        packet: {
          label: 'Packet',
          metrics: [
            { ...lanMetrics.ipsec_rx_packets, label: 'In', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
            { ...lanMetrics.ipsec_tx_packets, label: 'Out', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
          ],
        },
        quality: {
          label: 'Quality',
          subTabs: [
            {
              label: 'Rekey', tabId: 'paloalto-vpn-rekey', metrics: [
                { ...lanMetrics.ipsec_rekeys, type: CHART_TYPE.line, stacked: false, order: 0 },
              ],
            },
            {
              label: 'Failure', tabId: 'paloalto-vpn-failure', metrics: [
                { ...lanMetrics.ipsec_errors, type: CHART_TYPE.line, stacked: false, order: 0 },
                { ...lanMetrics.ipsec_drops, type: CHART_TYPE.line, stacked: false, order: 1 },
              ],
            },
          ],
        },
      },
    },
    hamember: {
      label: 'HA',
      healthStatus: true,
      configuration: {
        role: { label: 'Role' }, serial: { label: 'Serial' }, state: { label: 'State', detection: true },
        running_sync: { label: 'Running configuration sync' }, ha_links: { label: 'HA links' },
        link_monitoring: { label: 'Link monitoring' }, path_monitoring: { label: 'Path monitoring' },
        state_synchronization: { label: 'State synchronization' },
        role_changes: { label: 'Role changes' },
        peer_unavailable_since: { label: 'Peer unavailable since' },
        peer_unavailable_for: { label: 'Peer unavailable for' },
        failovers: { label: 'Failovers' },
        last_failover: { label: 'Last failover' },
        time_since_last_failover: { label: 'Time since last failover' },
      },
      metrics: {
        ha_role_active: { ...lanMetrics.ha_role_active, ...metricTypes.ratio, metric: 'ha_role_active' },
        ha_member_reachable: lanMetrics.ha_member_reachable,
        ha_configuration_synchronized: lanMetrics.ha_configuration_synchronized,
        ha_link_monitoring_up: lanMetrics.ha_link_monitoring_up,
        ha_path_monitoring_up: lanMetrics.ha_path_monitoring_up,
        ha_state_sync_up: lanMetrics.ha_state_sync_up,
        ha_sessions_synchronized: lanMetrics.ha_sessions_synchronized,
        ha_sessions_pending: lanMetrics.ha_sessions_pending,
        ha_role_changes_total: lanMetrics.ha_role_changes_total,
        ha_role_change_events: lanMetrics.ha_role_change_events,
        ha_failovers_total: lanMetrics.ha_failovers_total,
        ha_failover_events: lanMetrics.ha_failover_events,
        ha_transitions_total: lanMetrics.ha_transitions_total,
        ha_flaps_total: lanMetrics.ha_flaps_total,
        ha_links_up: lanMetrics.ha_links_up,
        ha_links_total: lanMetrics.ha_links_total,
        ha_links_up_percent: lanMetrics.ha_links_up_percent,
        ha1_link_up: lanMetrics.ha1_link_up,
        ha1_backup_link_up: lanMetrics.ha1_backup_link_up,
        ha2_link_up: lanMetrics.ha2_link_up,
        ha2_backup_link_up: lanMetrics.ha2_backup_link_up,
        ha3_link_up: lanMetrics.ha3_link_up,
        ha4_link_up: lanMetrics.ha4_link_up,
        ha4_backup_link_up: lanMetrics.ha4_backup_link_up,
        ha_control_packets_in: lanMetrics.ha_control_packets_in,
        ha_control_packets_out: lanMetrics.ha_control_packets_out,
        ha_control_drops: lanMetrics.ha_control_drops,
        ha_control_errors: lanMetrics.ha_control_errors,
      },
      totals: {
        total: {
          label: 'Totals',
          tabs: {
            state: {
              label: 'State',
              subTabs: [
                { tabId: 'paloalto-ha-totals-active-role', ...paloaltoLineTotal('Active Role', { ...lanMetrics.ha_role_active, ...metricTypes.ratio, metric: 'ha_role_active' }) },
                { tabId: 'paloalto-ha-totals-reachable', ...paloaltoLineTotal('Reachable', lanMetrics.ha_member_reachable) },
                { tabId: 'paloalto-ha-totals-synchronized', ...paloaltoLineTotal('Synchronized', lanMetrics.ha_configuration_synchronized) },
              ],
            },
            links: paloaltoLineTotal('Link Up %', lanMetrics.ha_links_up_percent),
            failover: paloaltoLineTotal('Role Change', lanMetrics.ha_role_change_events),
          },
        },
      },
      single: {
        state: {
          label: 'State',
          metrics: [
            { ...lanMetrics.ha_role_active, ...metricTypes.ratio, metric: 'ha_role_active', label: 'Active Role', type: CHART_TYPE.line, stacked: false, order: 0 },
            { ...lanMetrics.ha_member_reachable, label: 'Reachable', type: CHART_TYPE.line, stacked: false, order: 1 },
            { ...lanMetrics.ha_configuration_synchronized, label: 'Synchronized', type: CHART_TYPE.line, stacked: false, order: 2 },
          ],
        },
        readiness: {
          label: 'Readiness',
          subTabs: [
            {
              label: 'Up', tabId: 'paloalto-ha-readiness-monitoring', metrics: [
                { ...lanMetrics.ha_link_monitoring_up, label: 'Link Monitoring', type: CHART_TYPE.line, stacked: false, order: 0 },
                { ...lanMetrics.ha_path_monitoring_up, label: 'Path Monitoring', type: CHART_TYPE.line, stacked: false, order: 1 },
                { ...lanMetrics.ha_state_sync_up, label: 'State Sync', type: CHART_TYPE.line, stacked: false, order: 2 },
              ],
            },
            {
              label: 'Session', tabId: 'paloalto-ha-readiness-session', metrics: [
                { ...lanMetrics.ha_sessions_synchronized, label: 'Synchronized', type: CHART_TYPE.line, stacked: false, order: 0 },
                { ...lanMetrics.ha_sessions_pending, label: 'Pending', type: CHART_TYPE.line, stacked: false, order: 1 },
              ],
            },
          ],
        },
        failover: {
          label: 'Failover',
          subTabs: [
            {
              label: 'Observed Event', tabId: 'paloalto-ha-observed-events', metrics: [
                { ...lanMetrics.ha_failover_events, label: 'Failovers', type: CHART_TYPE.line, stacked: false, order: 0 },
                { ...lanMetrics.ha_role_change_events, label: 'Role Changes', type: CHART_TYPE.line, stacked: false, order: 1 },
              ],
            },
            {
              label: 'Counter', tabId: 'paloalto-ha-failover-counters', metrics: [
                { ...lanMetrics.ha_failovers_total, label: 'Failovers', type: CHART_TYPE.line, stacked: false, order: 0 },
                { ...lanMetrics.ha_role_changes_total, type: CHART_TYPE.line, stacked: false, order: 1 },
                { ...lanMetrics.ha_transitions_total, type: CHART_TYPE.line, stacked: false, order: 2 },
                { ...lanMetrics.ha_flaps_total, label: 'Flaps', type: CHART_TYPE.line, stacked: false, order: 3 },
              ],
            },
          ],
        },
        links: {
          label: 'Link',
          subTabs: [
            {
              label: 'Count', tabId: 'paloalto-ha-links-count', metrics: [
                { ...lanMetrics.ha_links_up, label: 'Up', type: CHART_TYPE.line, stacked: false, order: 0 },
                { ...lanMetrics.ha_links_total, label: 'Total', type: CHART_TYPE.line, stacked: false, order: 1 },
              ],
            },
            {
              label: 'Up %', tabId: 'paloalto-ha-links-up-percent', metrics: [
                { ...lanMetrics.ha_links_up_percent, label: 'Up', type: CHART_TYPE.line, stacked: false, order: 0 },
              ],
            },
            {
              label: 'Individual', tabId: 'paloalto-ha-links-individual', metrics: [
                lanMetrics.ha1_link_up, lanMetrics.ha1_backup_link_up,
                lanMetrics.ha2_link_up, lanMetrics.ha2_backup_link_up,
                lanMetrics.ha3_link_up, lanMetrics.ha4_link_up, lanMetrics.ha4_backup_link_up,
              ].map((metric, order) => ({
                ...metric,
                label: metric.label.replace(/ Link Up$/, ''),
                type: CHART_TYPE.line,
                stacked: false,
                order,
              })),
            },
          ],
        },
        control: {
          label: 'Control Link',
          subTabs: [
            {
              label: 'Packet', tabId: 'paloalto-ha-control-packets', metrics: [
                { ...lanMetrics.ha_control_packets_in, label: 'In', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                { ...lanMetrics.ha_control_packets_out, label: 'Out', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
              ],
            },
            {
              label: 'Error', tabId: 'paloalto-ha-control-errors', metrics: [
                { ...lanMetrics.ha_control_drops, label: 'Drops', type: CHART_TYPE.line, stacked: false, order: 0 },
                { ...lanMetrics.ha_control_errors, label: 'Errors', type: CHART_TYPE.line, stacked: false, order: 1 },
              ],
            },
          ],
        },
      },
    },
    routingpeer: {
      label: 'Routing Peer', healthStatus: true,
      configuration: {
        protocol: { label: 'Protocol' }, name: { label: 'Name' }, vsys: { label: 'VSYS' },
        virtual_router: { label: 'Virtual router' }, peer_address: { label: 'Peer address' },
        router_id: { label: 'Router ID' }, remote_as: { label: 'Remote AS' }, state: { label: 'State', detection: true },
        session_uptime: { label: 'Session uptime' },
      },
      metrics: {
        routing_peer_up: lanMetrics.routing_peer_up,
        routing_prefixes_received: lanMetrics.routing_prefixes_received, routing_prefixes_accepted: lanMetrics.routing_prefixes_accepted,
        routing_prefixes_advertised: lanMetrics.routing_prefixes_advertised, routing_updates_in: lanMetrics.routing_updates_in,
        routing_updates_out: lanMetrics.routing_updates_out, routing_flaps_total: lanMetrics.routing_flaps_total,
        routing_flap_events: lanMetrics.routing_flap_events,
      },
      totals: {
        total: {
          label: 'Totals',
          tabs: {
            peer_up: paloaltoLineTotal('Peer Up', lanMetrics.routing_peer_up),
            prefixes: paloaltoLineTotal('Prefix Received', lanMetrics.routing_prefixes_received),
            updates: {
              label: 'Update',
              subTabs: [
                { tabId: 'paloalto-routing-totals-update-in', ...paloaltoLineTotal('In', lanMetrics.routing_updates_in) },
                { tabId: 'paloalto-routing-totals-update-out', ...paloaltoLineTotal('Out', lanMetrics.routing_updates_out) },
              ],
            },
            flaps: paloaltoLineTotal('Flap', lanMetrics.routing_flap_events),
          },
        },
      },
      single: {
        peer_up: { label: 'Peer Up', metrics: [
          { ...lanMetrics.routing_peer_up, label: 'Up', type: CHART_TYPE.line, stacked: false, order: 0 },
        ] },
        prefixes: { label: 'Prefix', metrics: [
          { ...lanMetrics.routing_prefixes_received, label: 'Received' },
          { ...lanMetrics.routing_prefixes_accepted, label: 'Accepted' },
          { ...lanMetrics.routing_prefixes_advertised, label: 'Advertised' },
        ].map((metric, order) => ({ ...metric, type: CHART_TYPE.line, stacked: false, order })) },
        updates: { label: 'Update', subTabs: [
          {
            label: 'Update', tabId: 'paloalto-routing-update-rate', metrics: [
              { ...lanMetrics.routing_updates_in, label: 'In', type: CHART_TYPE.line, stacked: false, order: 0 },
              { ...lanMetrics.routing_updates_out, label: 'Out', type: CHART_TYPE.line, stacked: false, order: 1 },
            ],
          },
          {
            label: 'Flap Count', tabId: 'paloalto-routing-flap-count', metrics: [
              { ...lanMetrics.routing_flaps_total, label: 'Flap', type: CHART_TYPE.line, stacked: false, order: 0 },
            ],
          },
          {
            label: 'Flap Event', tabId: 'paloalto-routing-flap-event', metrics: [
              { ...lanMetrics.routing_flap_events, label: 'Flap', type: CHART_TYPE.line, stacked: false, order: 0 },
            ],
          },
        ] },
      },
    },
    natpool: {
      label: 'NAT Pool', healthStatus: true,
      configuration: { name: { label: 'Name' }, vsys: { label: 'VSYS' }, used: { label: 'Used' }, available: { label: 'Available' } },
      metrics: { nat_used: lanMetrics.nat_used, nat_available: lanMetrics.nat_available, nat_total: lanMetrics.nat_total, nat_used_percent: lanMetrics.nat_used_percent },
      totals: {
        total: {
          label: 'Totals',
          tabs: {
            utilization: paloaltoLineTotal('Used %', lanMetrics.nat_used_percent),
            used: paloaltoLineTotal('Used', lanMetrics.nat_used),
          },
        },
      },
      single: {
        capacity: { label: 'Capacity', metrics: [
          { ...lanMetrics.nat_used, type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.usedArea },
          { ...lanMetrics.nat_available, type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.freeArea },
          { ...lanMetrics.nat_total, type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.total },
        ] },
        utilization: { label: 'Used %', metrics: [
          { ...lanMetrics.nat_used_percent, type: CHART_TYPE.line, stacked: false, order: 0 },
        ] },
      },
    },
    gpgateway: {
      label: 'GlobalProtect Gateway', healthStatus: true, configuration: { name: { label: 'Name' }, client_versions: { label: 'Client versions' } },
      metrics: {
        globalprotect_active_tunnels: lanMetrics.globalprotect_active_tunnels, globalprotect_max_tunnels: lanMetrics.globalprotect_max_tunnels,
        globalprotect_used_percent: lanMetrics.globalprotect_used_percent, globalprotect_auth_failures: lanMetrics.globalprotect_auth_failures,
        globalprotect_current_users: lanMetrics.globalprotect_current_users, globalprotect_connection_successes: lanMetrics.globalprotect_connection_successes,
        globalprotect_connection_failures: lanMetrics.globalprotect_connection_failures, globalprotect_logins: lanMetrics.globalprotect_logins,
        globalprotect_logouts: lanMetrics.globalprotect_logouts, globalprotect_ipsec_tunnels: lanMetrics.globalprotect_ipsec_tunnels,
        globalprotect_ssl_tunnels: lanMetrics.globalprotect_ssl_tunnels, globalprotect_tunnel_setup_ms: lanMetrics.globalprotect_tunnel_setup_ms,
      },
      totals: {
        total: {
          label: 'Totals',
          tabs: {
            tunnels: paloaltoLineTotal('Tunnel', lanMetrics.globalprotect_active_tunnels),
            utilization: paloaltoLineTotal('Used %', lanMetrics.globalprotect_used_percent),
            users: paloaltoLineTotal('User', lanMetrics.globalprotect_current_users),
            auth_failures: paloaltoLineTotal('Auth Failure', lanMetrics.globalprotect_auth_failures),
          },
        },
      },
      single: { tunnels: { label: 'Tunnel', metrics: [
        { ...lanMetrics.globalprotect_active_tunnels, label: 'Active', type: CHART_TYPE.area, stacked: false, order: 0, color: Color.metric.usedArea },
        { ...lanMetrics.globalprotect_max_tunnels, label: 'Capacity', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.total },
      ] },
        utilization: { label: 'Used %', metrics: [{ ...lanMetrics.globalprotect_used_percent, label: 'Used %', type: CHART_TYPE.line, stacked: false, order: 0 }] },
        users: { label: 'User', metrics: [{ ...lanMetrics.globalprotect_current_users, label: 'Current', type: CHART_TYPE.line, stacked: false, order: 0 }] },
        protocols: { label: 'Protocol', metrics: [
          { ...lanMetrics.globalprotect_ipsec_tunnels, label: 'IPsec' },
          { ...lanMetrics.globalprotect_ssl_tunnels, label: 'SSL' },
        ].map((metric, order) => ({ ...metric, type: CHART_TYPE.area, stacked: true, order })) },
        connections: { label: 'Connection', metrics: [
          { ...lanMetrics.globalprotect_connection_successes, label: 'Successful' },
          { ...lanMetrics.globalprotect_connection_failures, label: 'Failed' },
        ].map((metric, order) => ({ ...metric, type: CHART_TYPE.line, stacked: false, order })) },
        tunnel_setup_time: { label: 'Tunnel Setup Time', metrics: [
          { ...lanMetrics.globalprotect_tunnel_setup_ms, label: 'Duration', type: CHART_TYPE.line, stacked: false, order: 0 },
        ] },
        authentication: { label: 'Authentication', subTabs: [
          {
            label: 'Failure', tabId: 'paloalto-gp-auth-failure', metrics: [
              { ...lanMetrics.globalprotect_auth_failures, label: 'Failed', type: CHART_TYPE.line, stacked: false, order: 0 },
            ],
          },
          {
            label: 'Login Activity', tabId: 'paloalto-gp-login-activity', metrics: [
              { ...lanMetrics.globalprotect_logins, type: CHART_TYPE.line, stacked: false, order: 0 },
              { ...lanMetrics.globalprotect_logouts, type: CHART_TYPE.line, stacked: false, order: 1 },
            ],
          },
        ] } },
    },
    sensor: {
      label: 'Hardware Sensor', healthStatus: true,
      configuration: { name: { label: 'Name' }, type: { label: 'Type' }, sensor_type: { label: 'Category' }, status: { label: 'Status' }, unit: { label: 'Unit' } },
      metrics: {
        temperature: lanMetrics.temperature,
        fan_speed: lanMetrics.fan_speed,
        voltage: lanMetrics.voltage,
      },
      // Keyed by sensor_type category: the LAN sensor folders link `sensor-<category>`.
      totals: {
        temperature: { label: 'Temperature', tabs: { temperature: paloaltoLineTotal('Temperature', lanMetrics.temperature) } },
        fan: { label: 'Fan', tabs: { fan: paloaltoLineTotal('Fan', lanMetrics.fan_speed) } },
        voltage: { label: 'Voltage', tabs: { voltage: paloaltoLineTotal('Voltage', lanMetrics.voltage) } },
      },
      single: {
        temperature: { label: 'Temperature', metrics: [{ ...lanMetrics.temperature, type: CHART_TYPE.line, stacked: false, order: 0 }] },
        fan: { label: 'Fan', metrics: [{ ...lanMetrics.fan_speed, type: CHART_TYPE.line, stacked: false, order: 0 }] },
        voltage: { label: 'Voltage', metrics: [{ ...lanMetrics.voltage, type: CHART_TYPE.line, stacked: false, order: 0 }] },
      },
    },
    dataplane: {
      label: 'Data Plane', healthStatus: true, configuration: { name: { label: 'Name' }, slot: { label: 'Slot' } },
      metrics: {
        dataplane_cpu_usage: lanMetrics.dataplane_cpu_usage, packet_buffer_used_percent: lanMetrics.packet_buffer_used_percent,
        packet_descriptor_used_percent: lanMetrics.packet_descriptor_used_percent,
        onchip_descriptor_used_percent: lanMetrics.onchip_descriptor_used_percent,
        flow_lookup_used_percent: lanMetrics.flow_lookup_used_percent,
        flow_fastpath_used_percent: lanMetrics.flow_fastpath_used_percent,
        flow_slowpath_used_percent: lanMetrics.flow_slowpath_used_percent,
      },
      totals: {
        total: {
          label: 'Totals',
          tabs: {
            cpu: paloaltoLineTotal('CPU', lanMetrics.dataplane_cpu_usage),
            packet_buffer: paloaltoLineTotal('Packet Buffer', lanMetrics.packet_buffer_used_percent),
            descriptors: {
              label: 'Descriptor',
              subTabs: [
                { tabId: 'paloalto-dataplane-totals-packet-descriptor', ...paloaltoLineTotal('Packet', lanMetrics.packet_descriptor_used_percent) },
                { tabId: 'paloalto-dataplane-totals-onchip-descriptor', ...paloaltoLineTotal('On-chip', lanMetrics.onchip_descriptor_used_percent) },
              ],
            },
            processing: {
              label: 'Packet Processing',
              subTabs: [
                { tabId: 'paloalto-dataplane-totals-lookup', ...paloaltoLineTotal('Lookup', lanMetrics.flow_lookup_used_percent) },
                { tabId: 'paloalto-dataplane-totals-fastpath', ...paloaltoLineTotal('Fastpath', lanMetrics.flow_fastpath_used_percent) },
                { tabId: 'paloalto-dataplane-totals-slowpath', ...paloaltoLineTotal('Slowpath', lanMetrics.flow_slowpath_used_percent) },
              ],
            },
          },
        },
      },
      single: {
        cpu: { label: 'CPU', metrics: [{ ...lanMetrics.dataplane_cpu_usage, label: 'Usage', type: CHART_TYPE.line, stacked: false, order: 0 }] },
        packet_buffer: { label: 'Packet Buffer', metrics: [{ ...lanMetrics.packet_buffer_used_percent, label: 'Used', type: CHART_TYPE.line, stacked: false, order: 0 }] },
        descriptors: { label: 'Descriptor', metrics: [
          { ...lanMetrics.packet_descriptor_used_percent, label: 'Packet' },
          { ...lanMetrics.onchip_descriptor_used_percent, label: 'On-chip' },
        ].map((metric, order) => ({ ...metric, type: CHART_TYPE.line, stacked: false, order })) },
        processing: { label: 'Packet Processing', metrics: [
          { ...lanMetrics.flow_lookup_used_percent, label: 'Lookup' },
          { ...lanMetrics.flow_fastpath_used_percent, label: 'Fastpath' },
          { ...lanMetrics.flow_slowpath_used_percent, label: 'Slowpath' },
        ].map((metric, order) => ({ ...metric, type: CHART_TYPE.line, stacked: false, order })) },
      },
    },
    license: {
      label: 'License', healthStatus: true,
      configuration: { name: { label: 'Name' }, feature: { label: 'Feature' }, expires_at: { label: 'Expires at' }, status: { label: 'Status' } },
      metrics: {}, totals: {}, single: {},
    },
    certificate: {
      label: 'Certificate', healthStatus: true,
      configuration: { name: { label: 'Name' }, subject: { label: 'Subject' }, expires_at: { label: 'Expires at' }, status: { label: 'Status' } },
      metrics: {}, totals: {}, single: {},
    },
    policy: {
      // Configuration only (table in Configuration); per-rule perf data is not kept.
      label: 'Policy',
      configuration: {
        name: { label: 'Name' }, vsys: { label: 'VSYS' }, rulebase: { label: 'Rulebase' },
        hit_count: { label: 'Hit count', type: 'number' }, state: { label: 'State' },
        last_hit: { label: 'Last hit' }, days_since_last_hit: { label: 'Days since last hit', type: 'number' },
        first_hit: { label: 'First hit' }, created: { label: 'Created' }, modified: { label: 'Modified' },
        last_reset: { label: 'Hit count reset' },
      },
      totals: {},
      single: {},
    },
  },
};
