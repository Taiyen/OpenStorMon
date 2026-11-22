import { CHART_TYPE } from "@const/pageResponse.constants";
import { IStorageSubsystem, ITechnologyHwType } from "../../Classes";
import { metricTypes } from "../../Definitions";
import { Color } from "@const/color.constants";
import { fortigateDeviceToolExcludedMetrics, fortigateDeviceRollupMetrics, canonicalPortDataTotals, canonicalPortPacketTotals, canonicalPortSingle, lanTrafficTotals } from './common/helpers';
import { lanMetrics } from './common/metrics';
import { lanTabs } from './common/tabs';

export const fortigate: ITechnologyHwType<IStorageSubsystem> = {
  label: 'FortiGate',
  subsystems: {
    device: {
      label: 'Device',
      pingable: true,
      customLinks: true,
      healthStatus: true,
      excluded: {
        customGroup: fortigateDeviceToolExcludedMetrics(),
        alerting: fortigateDeviceToolExcludedMetrics(),
        reporter: fortigateDeviceToolExcludedMetrics(),
      },
      template: {
        inheritFromSummary: true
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
        // Summary order: Data · hw-specific · CPU · Memory
        // (graphs only — simpleGraphs are always rendered before graphs)
        graphs: [
          {
            label: 'WAN Data [b]',
            partialMetrics: [
              { metric: 'bits_data_in',  type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
              { metric: 'bits_data_out', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
            ],
            childSubsystem: 'physical',
            skipNull: true,
          },
          { label: 'Sessions',        partialMetrics: [{ metric: 'sessions_total',        label: 'Sessions',        type: CHART_TYPE.line, stacked: false }] },
          { label: 'Sessions Used %', partialMetrics: [{ metric: 'sessions_used_percent', label: 'Sessions Used %', type: CHART_TYPE.line, stacked: false }] },
          {
            label: 'Setup Rate',
            partialMetrics: [
              { metric: 'setup_rate', type: CHART_TYPE.line, stacked: false },
            ],
            skipNull: true,
          },
          { label: 'SSL VPN users',   partialMetrics: [{ metric: 'ssl_users',             label: 'SSL VPN users',   type: CHART_TYPE.line, stacked: false }] },
          { label: 'CPU',             partialMetrics: [{ metric: 'cpu_usage',             label: 'CPU',             type: CHART_TYPE.line, stacked: false }] },
          { label: 'Memory',          partialMetrics: [{ metric: 'memory_used_percent',   label: 'Memory',          type: CHART_TYPE.line, stacked: false }] },
        ],
      },
      totals: {},
      single: {
        cpu: {
          label: 'CPU',
          metrics: [
            { ...lanMetrics.cpu_wait, label: 'IO Wait', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.fortinet.cpu.wait },
            { ...lanMetrics.cpu_system, label: 'System', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.fortinet.cpu.system },
            { ...lanMetrics.cpu_user, label: 'User', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.fortinet.cpu.user },
            { ...lanMetrics.cpu_idle, label: 'Idle', type: CHART_TYPE.area, stacked: true, order: 3, color: Color.fortinet.cpu.idle },
          ],
        },
        cpu_cores: {
          label: 'CPU %',
          metrics: [
            { ...lanMetrics.cpu_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.cpu.usage },
          ],
        },
        memory: {
          label: 'Memory',
          metrics: [
            { ...lanMetrics.memory_used, type: CHART_TYPE.line, stacked: false, order: 0 },
            { ...lanMetrics.memory_free, type: CHART_TYPE.line, stacked: false, order: 1 },
            { ...lanMetrics.memory_freeable, type: CHART_TYPE.line, stacked: false, order: 2 },
          ],
        },
        memory_percent: {
          label: 'Memory %',
          metrics: [
            { ...lanMetrics.memory_used_percent, type: CHART_TYPE.line, stacked: false, order: 0 },
          ],
        },
        sessions: {
          label: 'Sessions',
          subTabs: [
            {
              label: 'Total',
              tabId: 'sessions-count',
              metrics: [
                { ...lanMetrics.sessions_total, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.sessions },
                { ...lanMetrics.ipv4_sessions_total, type: CHART_TYPE.line, stacked: false, order: 1 },
                { ...lanMetrics.ipv6_sessions_total, type: CHART_TYPE.line, stacked: false, order: 2 },
              ],
            },
            {
              label: 'Percent',
              tabId: 'sessions-percent',
              metrics: [
                { ...lanMetrics.sessions_used_percent, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.sessions },
              ],
            },
          ],
        },
        setup_rate: {
          label: 'Setup Rate',
          metrics: [
            { ...lanMetrics.setup_rate, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.generic },
          ],
        },
        ssl_vpn: {
          label: 'SSL VPN',
          metrics: [
            { ...lanMetrics.ssl_users, type: CHART_TYPE.line, stacked: false, order: 0 },
            { ...lanMetrics.ssl_tunnels, type: CHART_TYPE.line, stacked: false, order: 1 },
            { ...lanMetrics.ssl_connections, type: CHART_TYPE.line, stacked: false, order: 2 },
          ],
        },
      },
      metrics: {
        cpu_usage: lanMetrics.cpu_usage,
        memory_used_percent: lanMetrics.memory_used_percent,
        sessions_total: lanMetrics.sessions_total,
        ipv4_sessions_total: lanMetrics.ipv4_sessions_total,
        ipv6_sessions_total: lanMetrics.ipv6_sessions_total,
        sessions_used_percent: lanMetrics.sessions_used_percent,
        setup_rate: lanMetrics.setup_rate,
        sensor_temperature: lanMetrics.sensor_temperature,
        sensor_alarms_total: lanMetrics.sensor_alarms_total,
        cpu_user: lanMetrics.cpu_user,
        cpu_system: lanMetrics.cpu_system,
        cpu_idle: lanMetrics.cpu_idle,
        cpu_wait: lanMetrics.cpu_wait,
        memory_used: lanMetrics.memory_used,
        memory_free: lanMetrics.memory_free,
        memory_freeable: lanMetrics.memory_freeable,
        ssl_users: lanMetrics.ssl_users,
        ssl_tunnels: lanMetrics.ssl_tunnels,
        ssl_connections: lanMetrics.ssl_connections,
        ...fortigateDeviceRollupMetrics(),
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
        central_management: { label: 'Central Mgmt', },
        license_status:    { label: 'License Status' },
        cert_count: { label: 'Certificates', },
        cert_expiring_soon: { label: 'Cert Expiring' },
        cert_next_expiry:  { label: 'Next Cert Expiry' },
        has_vpn: { label: 'IPsec VPN', },
        has_sdwan: { label: 'SD-WAN', },
        has_bgp: { label: 'BGP', },
        has_ospf: { label: 'OSPF', },
        has_ha: { label: 'HA Cluster', },
        has_fortiswitch: { label: 'Managed Switches', },
        has_fortiap: { label: 'Managed APs', },
        has_link_monitor: { label: 'Link', },
        has_ssl_vpn: { label: 'SSL VPN', },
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
        temperature: lanMetrics.temperature,
        fan_speed:   lanMetrics.fan_speed,
        voltage:     lanMetrics.voltage,
      },
      totals: {
        total: {
          label: 'Total',
          tabs: {
            temperature: {
              label: 'Temperature',
              metrics: [
                { ...lanMetrics.temperature, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.hardware.temperature },
              ],
            },
            fan: {
              label: 'Fan',
              metrics: [
                { ...lanMetrics.fan_speed, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.hardware.fan },
              ],
            },
            voltage: {
              label: 'Voltage',
              metrics: [
                { ...lanMetrics.voltage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.hardware.voltage },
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
                { ...lanMetrics.temperature, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.hardware.temperature },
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
                { ...lanMetrics.fan_speed, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.hardware.fan },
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
                { ...lanMetrics.voltage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.hardware.voltage },
              ],
            },
          },
        },
      },
      single: {
        temperature: {
          label: 'Temperature',
          metrics: [
            { ...lanMetrics.temperature, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.hardware.temperature },
          ],
        },
        fan: {
          label: 'Fan',
          metrics: [
            { ...lanMetrics.fan_speed, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.hardware.fan },
          ],
        },
        voltage: {
          label: 'Voltage',
          metrics: [
            { ...lanMetrics.voltage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.hardware.voltage },
          ],
        },
      },
    },
    vdom: {
      label: 'VDOM',
      metrics: {
        cpu_usage: lanMetrics.cpu_usage,
        memory_used_percent: lanMetrics.memory_used_percent,
        sessions_total: lanMetrics.sessions_total,
        ipv4_sessions_total: lanMetrics.ipv4_sessions_total,
        ipv6_sessions_total: lanMetrics.ipv6_sessions_total,
        setup_ratio: lanMetrics.setup_ratio,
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
                { ...lanMetrics.cpu_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
              ],
            },
            memory: {
              label: 'Memory %',
              metrics: [
                { ...lanMetrics.memory_used_percent, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.memory.usedPercent },
              ],
            },
            sessions: {
              label: 'Sessions',
              metrics: [
                { ...lanMetrics.sessions_total, type: CHART_TYPE.area, stacked: true, order: 0 },
              ],
            },
            setup_rate: {
              label: 'Setup Rate',
              metrics: [
                { ...lanMetrics.setup_ratio, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.generic },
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
                { ...lanMetrics.cpu_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
              ],
            },
            memory: {
              label: 'Memory %',
              metrics: [
                { ...lanMetrics.memory_used_percent, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.memory.usedPercent },
              ],
            },
            sessions: {
              label: 'Sessions',
              metrics: [
                { ...lanMetrics.sessions_total, type: CHART_TYPE.area, stacked: true, order: 0 },
              ],
            },
            setup_rate: {
              label: 'Setup Rate',
              metrics: [
                { ...lanMetrics.setup_ratio, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.generic },
              ],
            },
          },
        },
      },
      single: {
        cpu: {
          label: 'CPU %',
          metrics: [
            { ...lanMetrics.cpu_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
          ],
        },
        memory: {
          label: 'Memory %',
          metrics: [
            { ...lanMetrics.memory_used_percent, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.memory.usedPercent },
          ],
        },
        sessions: {
          label: 'Sessions',
          metrics: [
            { ...lanMetrics.sessions_total, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.sessions },
          ],
        },
        setup_rate: {
          label: 'Setup Rate',
          metrics: [
            { ...lanMetrics.setup_ratio, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.generic },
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
        cpu_wait: lanMetrics.cpu_wait,
      },
      totals: {
        profile: {
          label: 'CPU %',
          tabs: {
            usage: {
              label: 'CPU %',
              metrics: [
                { ...lanMetrics.cpu_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.cpu.usage },
              ],
            },
          },
        },
      },
      single: {
        profile: {
          label: 'CPU %',
          metrics: [
            { ...lanMetrics.cpu_wait, label: 'IO Wait', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.fortinet.cpu.wait },
            { ...lanMetrics.cpu_system, label: 'System', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.fortinet.cpu.system },
            { ...lanMetrics.cpu_user, label: 'User', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.fortinet.cpu.user },
            { ...lanMetrics.cpu_idle, label: 'Idle', type: CHART_TYPE.area, stacked: true, order: 3, color: Color.fortinet.cpu.idle },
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
        working_state: { label: 'State', detection: true },
        operational_status: { label: 'Operational status', detection: true },
        admin_status: { label: 'Admin status', detection: true },
        vlan_id: { label: 'VLAN ID', detection: true },
        vlan_id_list: { label: 'VLAN IDs', type: 'string', detection: true },
        vdom: { label: 'VDOM', detection: true },
        description:        { label: 'Description' },
        mac_address:        { label: 'MAC address' },
        sfp_present: { label: 'SFP Present', detection: true },
        sfp_vendor:         { label: 'SFP Vendor' },
        sfp_model:          { label: 'SFP Model' },
        duplex: { label: 'Duplex', detection: true },
        isl:                { label: 'ISL' },
      },
      totals: {
        data: canonicalPortDataTotals({ utilization: true, shortLabels: true }),
        packet: canonicalPortPacketTotals({ omitDiscards: true }),
      },
      single: {
        ...canonicalPortSingle({ packetUnicastOnly: true, omitDiscards: true }),
      },
      // Port metrics are exposed through canonicalPortSingle, but its Packet
      // tab nests unicast_pkts_in/out under subTabs (not a flat `metrics`
      // array), so the page-scan label lookup can't resolve them. Declaring
      // the metrics map here lets getMetric resolve labels/units directly.
      metrics: {
        bits_data_in:     lanMetrics.bits_data_in,
        bits_data_out:    lanMetrics.bits_data_out,
        data_in:          lanMetrics.data_in,
        data_out:         lanMetrics.data_out,
        utilization_in:   lanMetrics.utilization_in,
        utilization_out:  lanMetrics.utilization_out,
        unicast_pkts_in:  lanMetrics.unicast_pkts_in,
        unicast_pkts_out: lanMetrics.unicast_pkts_out,
        error_in:         lanMetrics.error_in,
        error_out:        lanMetrics.error_out,
      },
    },
    vlan: {
      label: 'VLAN',
      aliases: true,
      configuration: {
        alias:              { label: 'Alias' },
        vdom: { label: 'VDOM', detection: true },
        vlan_id: { label: 'VLAN ID', detection: true },
        vlan_id_list: { label: 'VLAN IDs', type: 'string', detection: true },
        parent_interface:   { label: 'Parent' },
        speed: { label: 'Speed', ...metricTypes.network_speed, decimal: 0, detection: true },
        working_state: { label: 'State', detection: true },
        operational_status: { label: 'Operational status', detection: true },
        admin_status: { label: 'Admin status', detection: true },
        ip_address:         { label: 'IP address' },
        mac_address:        { label: 'MAC address' },
        isl:                { label: 'ISL' },
      },
      totals: lanTrafficTotals({ packets: true, errors: true }),
      single: {
        bits_data:   lanTabs.single.data.bits_data,
        data:        lanTabs.single.data.data,
        packet:      lanTabs.single.packet.packet,
        error:       lanTabs.single.packet.error,
      },
    },
    portchannel: {
      label: 'Port Channel',
      aliases: true,
      customLinks: true,
      configuration: {
        alias:              { label: 'Alias' },
        vdom: { label: 'VDOM', detection: true },
        aggregate_type:     { label: 'Aggregate' },
        aggregate_member:   { label: 'Members' },
        port_channel_members: { label: 'Port channel members' },
        speed: { label: 'Speed', ...metricTypes.network_speed, decimal: 0, detection: true },
        working_state: { label: 'State', detection: true },
        operational_status: { label: 'Operational status', detection: true },
        admin_status: { label: 'Admin status', detection: true },
        vlan_id_list: { label: 'VLAN IDs', type: 'string', detection: true },
        ip_address:         { label: 'IP address' },
        mac_address:        { label: 'MAC address' },
        isl:                { label: 'ISL' },
      },
      totals: lanTrafficTotals({ utilization: true, errors: true }),
      single: {
        bits_data:   lanTabs.single.data.bits_data,
        data:        lanTabs.single.data.data,
        utilization: lanTabs.single.data.utilization,
        error:       lanTabs.single.packet.error,
      },
    },
    tunnel: {
      label: 'Tunnel Interface',
      aliases: true,
      configuration: {
        alias:              { label: 'Alias' },
        vdom: { label: 'VDOM', detection: true },
        working_state: { label: 'State', detection: true },
        operational_status: { label: 'Operational status', detection: true },
        admin_status: { label: 'Admin status', detection: true },
        ip_address:         { label: 'IP address' },
        mac_address:        { label: 'MAC address' },
      },
      totals: {
        total: {
          ...canonicalPortDataTotals({ shortLabels: true }),
          label: 'Total',
        },
        data: canonicalPortDataTotals({ shortLabels: true }),
      },
      single: {
        bits_data:   lanTabs.single.data.bits_data,
        data:        lanTabs.single.data.data,
        error:       lanTabs.single.packet.error,
      },
    },
    vpntunnel: {
      label: 'VPN Tunnel',
      configuration: {
        vdom: { label: 'VDOM', detection: true },
        name:           { label: 'Tunnel' },
        type: { label: 'Type' },
        remote_gateway: { label: 'Remote GW' },
        p2name:         { label: 'Phase-2' },
        proxy_src:      { label: 'Source' },
        proxy_dst:      { label: 'Destination' },
        tunnel_status: { label: 'Status', detection: true },
        user_name:      { label: 'User' },
        remote_host:    { label: 'Remote Host' },
      },
      metrics: {
        ipsec_tx_bits: lanMetrics.ipsec_tx_bits,
        ipsec_rx_bits: lanMetrics.ipsec_rx_bits,
      },
      totals: {
        total: {
          label: 'Total',
          tabs: {
            throughput: {
              label: 'Throughput',
              metrics: [
                { ...lanMetrics.ipsec_rx_bits, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                { ...lanMetrics.ipsec_tx_bits, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
              ],
            },
          },
        },
      },
      single: {
        throughput: {
          label: 'Throughput',
          metrics: [
            { ...lanMetrics.ipsec_rx_bits, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
            { ...lanMetrics.ipsec_tx_bits, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
          ],
        },
      },
    },
    sdwanmember: {
      label: 'SD-WAN',
      configuration: {
        vdom: { label: 'VDOM', detection: true },
        sla:           { label: 'SLA' },
        interface:     { label: 'Interface' },
        member_status: { label: 'Status', detection: true },
      },
      metrics: {
        resp_t:          lanMetrics.resp_t,
        latency_jitter:  lanMetrics.latency_jitter,
        packet_loss:     lanMetrics.packet_loss,
        data_out:        lanMetrics.data_out,
        data_in:         lanMetrics.data_in,
        sessions_total:  lanMetrics.sessions_total,
      },
      totals: {
        total: {
          label: 'Total',
          tabs: {
            sla: {
              label: 'SLA',
              metrics: [
                { ...lanMetrics.resp_t,     type: CHART_TYPE.line, stacked: false, order: 0 },
                { ...lanMetrics.latency_jitter,      type: CHART_TYPE.line, stacked: false, order: 1 },
                { ...lanMetrics.packet_loss, type: CHART_TYPE.line, stacked: false, order: 2 },
              ],
            },
            bandwidth: {
              label: 'Bandwidth',
              metrics: [
                { ...lanMetrics.data_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                { ...lanMetrics.data_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
              ],
            },
            sessions: {
              label: 'Sessions',
              metrics: [
                { ...lanMetrics.sessions_total, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.sessions },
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
                { ...lanMetrics.resp_t, type: CHART_TYPE.line, stacked: false, order: 0 },
              ],
            },
            {
              label: 'Jitter',
              metrics: [
                { ...lanMetrics.latency_jitter, type: CHART_TYPE.line, stacked: false, order: 0 },
              ],
            },
            {
              label: 'Packet Loss',
              metrics: [
                { ...lanMetrics.packet_loss, type: CHART_TYPE.line, stacked: false, order: 0 },
              ],
            },
          ],
        },
        bandwidth: {
          label: 'Bandwidth',
          metrics: [
            { ...lanMetrics.data_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
            { ...lanMetrics.data_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
          ],
        },
        sessions: {
          label: 'Sessions',
          metrics: [
            { ...lanMetrics.sessions_total, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.sessions },
          ],
        },
      },
    },
    linkmonitor: {
      label: 'Link',
      configuration: {
        vdom: { label: 'VDOM', detection: true },
        monitor:      { label: 'Monitor' },
        link: { label: 'Link', detection: true },
        probe_status: { label: 'Status', detection: true },
      },
      metrics: {
        resp_t:          lanMetrics.resp_t,
        latency_jitter:  lanMetrics.latency_jitter,
        packet_loss:     lanMetrics.packet_loss,
        data_out:        lanMetrics.data_out,
        data_in:         lanMetrics.data_in,
        sessions_total:  lanMetrics.sessions_total,
      },
      totals: {
        total: {
          label: 'Total',
          tabs: {
            sla: {
              label: 'SLA',
              metrics: [
                { ...lanMetrics.resp_t,     type: CHART_TYPE.line, stacked: false, order: 0 },
                { ...lanMetrics.latency_jitter,      type: CHART_TYPE.line, stacked: false, order: 1 },
                { ...lanMetrics.packet_loss, type: CHART_TYPE.line, stacked: false, order: 2 },
              ],
            },
            bandwidth: {
              label: 'Bandwidth',
              metrics: [
                { ...lanMetrics.data_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                { ...lanMetrics.data_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
              ],
            },
            sessions: {
              label: 'Sessions',
              metrics: [
                { ...lanMetrics.sessions_total, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.sessions },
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
                { ...lanMetrics.resp_t, type: CHART_TYPE.line, stacked: false, order: 0 },
              ],
            },
            {
              label: 'Jitter',
              metrics: [
                { ...lanMetrics.latency_jitter, type: CHART_TYPE.line, stacked: false, order: 0 },
              ],
            },
            {
              label: 'Packet Loss',
              metrics: [
                { ...lanMetrics.packet_loss, type: CHART_TYPE.line, stacked: false, order: 0 },
              ],
            },
          ],
        },
        bandwidth: {
          label: 'Bandwidth',
          metrics: [
            { ...lanMetrics.data_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
            { ...lanMetrics.data_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
          ],
        },
        sessions: {
          label: 'Sessions',
          metrics: [
            { ...lanMetrics.sessions_total, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.sessions },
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
        vdom: { label: 'VDOM', detection: true },
        neighbor_ip:  { label: 'Neighbor IP' },
        remote_as:    { label: 'Remote AS' },
        local_ip:     { label: 'Local IP' },
        protocol:     { label: 'Protocol' },
        admin_status: { label: 'Admin Status', detection: true },
        state: { label: 'State', detection: true },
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
        vdom: { label: 'VDOM', detection: true },
        neighbor_ip: { label: 'Neighbor IP' },
        router_id:   { label: 'Router ID' },
        priority:    { label: 'Priority' },
        state: { label: 'State', detection: true },
      },
      metrics: {},
      totals: {},
      single: {},
    },
    hamember: {
      label: 'HA',
      configuration: {
        hostname: { label: 'Hostname', detection: true },
        serial_no:       { label: 'Serial' },
        role: { label: 'Role', detection: true },
        priority:        { label: 'Priority' },
        sync_status: { label: 'Sync Status', detection: true },
        checksum_global: { label: 'Checksum (global)' },
        checksum_root:   { label: 'Checksum (root)' },
      },
      metrics: {
        cpu_usage:           lanMetrics.cpu_usage,
        memory_used_percent: lanMetrics.memory_used_percent,
        network_usage:       lanMetrics.network_usage,
        sessions_total:      lanMetrics.sessions_total,
        packet_rate:         lanMetrics.packet_rate,
        data_rate:           lanMetrics.data_rate,
        virus_events_total:  lanMetrics.virus_events_total,
        ips_events_total:    lanMetrics.ips_events_total,
      },
      totals: {
        total: {
          label: 'Total',
          tabs: {
            cpu: {
              label: 'CPU %',
              metrics: [
                { ...lanMetrics.cpu_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
              ],
            },
            memory: {
              label: 'Memory %',
              metrics: [
                { ...lanMetrics.memory_used_percent, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.write },
              ],
            },
            sessions: {
              label: 'Sessions',
              metrics: [
                { ...lanMetrics.sessions_total, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.sessions },
              ],
            },
            data_rate: {
              label: 'Data',
              metrics: [
                { ...lanMetrics.data_rate, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.generic },
              ],
            },
            packet_rate: {
              label: 'Packet',
              metrics: [
                { ...lanMetrics.packet_rate, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.generic },
              ],
            },
            network: {
              label: 'Network Usage %',
              metrics: [
                { ...lanMetrics.network_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.generic },
              ],
            },
            security_events: {
              label: 'Security Events',
              metrics: [
                { ...lanMetrics.virus_events_total, type: CHART_TYPE.line, stacked: false, order: 0 },
                { ...lanMetrics.ips_events_total,   type: CHART_TYPE.line, stacked: false, order: 1 },
              ],
            },
          },
        },
      },
      single: {
        cpu: {
          label: 'CPU %',
          metrics: [
            { ...lanMetrics.cpu_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
          ],
        },
        memory: {
          label: 'Memory %',
          metrics: [
            { ...lanMetrics.memory_used_percent, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.write },
          ],
        },
        sessions: {
          label: 'Sessions',
          metrics: [
            { ...lanMetrics.sessions_total, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.sessions },
          ],
        },
        data_rate: {
          label: 'Data',
          metrics: [
            { ...lanMetrics.data_rate, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.generic },
          ],
        },
        packet_rate: {
          label: 'Packet',
          metrics: [
            { ...lanMetrics.packet_rate, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.generic },
          ],
        },
        network: {
          label: 'Network Usage %',
          metrics: [
            { ...lanMetrics.network_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.generic },
          ],
        },
        security_events: {
          label: 'Security Events',
          metrics: [
            { ...lanMetrics.virus_events_total, type: CHART_TYPE.line, stacked: false, order: 0 },
            { ...lanMetrics.ips_events_total,   type: CHART_TYPE.line, stacked: false, order: 1 },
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
        os_version: { label: 'OS Version', detection: true },
        connection_state: { label: 'Connection', detection: true },
        radio_count:   { label: 'Radios', detection: true },
        channel_list:  { label: 'Channels' },
        channels:      { label: 'Radio IDs' },
        fortigate_uplink_iface: { label: 'FortiGate Interface' },
        connecting_from:        { label: 'AP IP' },
      },
      metrics: {
        cpu_usage:           lanMetrics.cpu_usage,
        memory_free:         lanMetrics.memory_free,
        memory_used_percent: lanMetrics.memory_used_percent,
        radio_data_out:      lanMetrics.radio_data_out,
        radio_data_in:       lanMetrics.radio_data_in,
        radio_retries_out:   lanMetrics.radio_retries_out,
        radio_discards_out:  lanMetrics.radio_discards_out,
      },
      totals: {
        total: {
          label: 'Total',
          tabs: {
            cpu: {
              label: 'CPU %',
              metrics: [
                { ...lanMetrics.cpu_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.cpu.usage },
              ],
            },
            mem_free: {
              label: 'Memory %',
              metrics: [
                { ...lanMetrics.memory_used_percent, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.memory.usedPercent },
              ],
            },
            radio: {
              label: 'Radio',
              metrics: [
                { ...lanMetrics.radio_data_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
                { ...lanMetrics.radio_data_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
              ],
            },
            retries: {
              label: 'Retries / Discards',
              metrics: [
                { ...lanMetrics.radio_retries_out,  type: CHART_TYPE.line, stacked: false, order: 0 },
                { ...lanMetrics.radio_discards_out, type: CHART_TYPE.line, stacked: false, order: 1 },
              ],
            },
          },
        },
      },
      single: {
        cpu: {
          label: 'CPU %',
          metrics: [
            { ...lanMetrics.cpu_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.cpu.usage },
          ],
        },
        mem_free: {
          label: 'Memory %',
          metrics: [
            { ...lanMetrics.memory_used_percent, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.memory.usedPercent },
          ],
        },
        radio: {
          label: 'Radio',
          metrics: [
            { ...lanMetrics.radio_data_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
            { ...lanMetrics.radio_data_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
          ],
        },
        retries: {
          label: 'Retries / Discards',
          metrics: [
            { ...lanMetrics.radio_retries_out,  type: CHART_TYPE.line, stacked: false, order: 0 },
            { ...lanMetrics.radio_discards_out, type: CHART_TYPE.line, stacked: false, order: 1 },
          ],
        },
      },
    },
  },
};
