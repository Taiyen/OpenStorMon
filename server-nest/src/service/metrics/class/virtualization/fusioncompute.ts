import { UNIT } from "@const/subsystemMetricsResponse.constants";
import { ITechnologyHwType } from '../../Classes';
import { metricTypes } from '../../Definitions';
import { UNIT_PREFIX } from "@const/pageResponse.constants";
import { Color } from "@const/color.constants";
import { FUSIONCOMPUTE_NETWORK_TYPE_LABELS } from '@const/microservices.constants';
import { IVirtualizationSubsystem } from './common/types';

export const fusioncompute: ITechnologyHwType<IVirtualizationSubsystem> = {
  label: 'FusionCompute',
  order: 5,
  subsystems: {
    site: {
      label: 'Site',
      excludedTools: {
        all: true
      }
    },
    cluster: {
      label: 'Cluster',
      configuration: {
        cpu_speed_total: {
          label: 'CPU Speed Total',
          unit: UNIT.hertz,
          defaultPrefix: UNIT_PREFIX.giga,
        },
        cpu_allocated_mhz: {
          label: 'CPU Allocated',
          unit: UNIT.hertz,
          defaultPrefix: UNIT_PREFIX.giga,
        },
        memory_total: {
          label: 'Memory',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
        },
        memory_allocated: {
          label: 'Memory Allocated',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
        },
        ha_enabled: {
          label: 'HA Enabled',
          detection: true,
        },
        drs_enabled: {
          label: 'DRS Enabled',
          detection: true,
        },
      },
      metrics: {
        cpu_utilization_percent: {
          ...metricTypes.percent,
          metric: 'cpu_utilization_percent',
          label: 'Utilization',
          longLabel: 'CPU Utilization %',
        },
        memory_used_percent: {
          ...metricTypes.percent,
          metric: 'memory_used_percent',
          label: 'Used',
          longLabel: 'Memory Used %',
        },
        disk_used_percent: {
          ...metricTypes.percent,
          metric: 'disk_used_percent',
          label: 'Used',
          longLabel: 'Disk Used %',
        },
        disk_io_in: {
          ...metricTypes.throughput,
          metric: 'disk_io_in',
          label: 'Write',
          longLabel: 'Disk IO In',
        },
        disk_io_out: {
          ...metricTypes.throughput,
          metric: 'disk_io_out',
          label: 'Read',
          longLabel: 'Disk IO Out',
        },
        nic_byte_in_usage_percent: {
          ...metricTypes.percent,
          metric: 'nic_byte_in_usage_percent',
          label: 'Read',
          longLabel: 'LAN In %',
        },
        nic_byte_out_usage_percent: {
          ...metricTypes.percent,
          metric: 'nic_byte_out_usage_percent',
          label: 'Write',
          longLabel: 'LAN Out %',
        },
        nic_byte_in: {
          ...metricTypes.throughput,
          metric: 'nic_byte_in',
          label: 'Read',
          longLabel: 'LAN In',
        },
        nic_byte_out: {
          ...metricTypes.throughput,
          metric: 'nic_byte_out',
          label: 'Write',
          longLabel: 'LAN Out',
        },
        domu_memory_total: {
          ...metricTypes.memory,
          metric: 'domu_memory_total',
          label: 'DomU Total',
          longLabel: 'DomU Memory Total',
        },
        domu_memory_used_percent: {
          ...metricTypes.percent,
          metric: 'domu_memory_used_percent',
          label: 'DomU',
          longLabel: 'DomU Memory Used %',
        },
      },
      overview: {
        sections: {
          configuration: {
            'System': {
              keys: ['cpu_speed_total', 'cpu_allocated_mhz', 'memory_total', 'memory_allocated', 'ha_enabled', 'drs_enabled']
            }
          },
        },
        graphs: [
          {
            label: 'CPU %',
            partialMetrics: [{
              metric: 'cpu_utilization_percent',
              type: 'line',
              stacked: false,
              color: Color.metric.primary
            }],
          },
          {
            label: 'Memory %',
            partialMetrics: [{
              metric: 'memory_used_percent',
              type: 'line',
              stacked: false,
              color: Color.metric.primary
            }],
          },
          {
            label: 'DomU Memory %',
            partialMetrics: [{
              metric: 'domu_memory_used_percent',
              type: 'line',
              stacked: false,
              color: Color.metric.primary
            }],
          },
          {
            label: 'Disk %',
            partialMetrics: [{
              metric: 'disk_used_percent',
              type: 'line',
              stacked: false,
              color: Color.metric.primary
            }],
          },
          {
            label: 'Disk IO',
            partialMetrics: [{
              metric: 'disk_io_in',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.metric.write
            }, {
              metric: 'disk_io_out',
              type: 'line',
              stacked: false,
              order: -1,
              color: Color.metric.read
            }],
          },
          {
            label: 'LAN',
            partialMetrics: [{
              metric: 'nic_byte_in',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.metric.write
            }, {
              metric: 'nic_byte_out',
              type: 'line',
              stacked: false,
              order: -1,
              color: Color.metric.read
            }],
          },
        ],
        configurationTable: {
          label: 'Host Configuration',
          subsystem: 'host',
          properties: ['ip_address', 'cpu_model', 'cpu_count', 'memory_total', 'status']
        },
      },
      heatmap: [{
        label: 'CPU',
        key: 'cpu_utilization_percent',
        percent: 'cpu_utilization_percent'
      },
      {
        label: 'Memory',
        key: 'memory_used_percent',
        percent: 'memory_used_percent'
      }],
    },
    host: {
      label: 'Host',
      customLinks: true,
      aliases: true,
      configuration: {
        ip_address: {
          label: 'IP Address', detection: true
        },
        cpu_model: {
          label: 'CPU Model',
          detection: true,
        },
        cpu_count: {
          label: 'CPU',
          decimal: 0,
          detection: true,
        },
        memory_total: {
          label: 'Memory',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
          detection: true,
        },
        status: {
          label: 'Status',
          detection: true,
        },
        is_maintaining: {
          label: 'Maintenance Mode',
          detection: true,
        },
        version: {
          label: 'Version',
          detection: true,
        },
        hypervisor: {
          label: 'Hypervisor',
        },
        arch: {
          label: 'Architecture',
        },
        cpu_vendor: {
          label: 'CPU Vendor',
          detection: true,
        },
        os_vendor: {
          label: 'OS Vendor',
        },
        ntp_servers: {
          label: 'NTP Servers',
        },
        gpu_capacity: {
          label: 'GPU Capacity',
          decimal: 0,
          detection: true
        },
        datastore_total: {
          label: 'Datastore Total',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
        },
        datastore_used: {
          label: 'Datastore Used',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
        },
        multi_path_mode: {
          label: 'Multipath Mode',
        },
        is_failover_host: {
          label: 'Failover Host',
        },
      },
      metrics: {
        cpu_utilization_percent: {
          ...metricTypes.percent,
          metric: 'cpu_utilization_percent',
          label: 'Utilization',
          longLabel: 'CPU Utilization %',
        },
        dom0_cpu_usage_percent: {
          ...metricTypes.percent,
          metric: 'dom0_cpu_utilization_percent',
          label: 'Dom0',
          longLabel: 'Dom0 CPU Utilization %',
        },
        domu_cpu_utilization_percent: {
          ...metricTypes.percent,
          metric: 'domu_cpu_utilization_percent',
          label: 'DomU',
          longLabel: 'DomU CPU Utilization %',
        },
        cpu_utilization_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores',
          label: 'Usage',
          longLabel: 'CPU Usage',
        },
        cpu_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_cores',
          label: 'Cores',
          longLabel: 'CPU Cores',
        },
        cpu_cores_wr: {
          ...metricTypes.cpu_core,
          metric: 'cpu_cores_wr',
          label: 'Cores WR',
          longLabel: 'CPU Cores Weighted',
        },
        memory_used_percent: {
          ...metricTypes.percent,
          metric: 'memory_used_percent',
          label: 'Used',
          longLabel: 'Memory Used %',
        },
        dom0_memory_used_percent: {
          ...metricTypes.percent,
          metric: 'dom0_memory_used_percent',
          label: 'Dom0',
          longLabel: 'Dom0 Memory Used %',
        },
        domu_memory_used_percent: {
          ...metricTypes.percent,
          metric: 'domu_memory_used_percent',
          label: 'DomU',
          longLabel: 'DomU Memory Used %',
        },
        memory_total: {
          ...metricTypes.memory,
          metric: 'memory_total',
          label: 'Total',
          longLabel: 'Memory Total',
        },
        memory_used: {
          ...metricTypes.memory,
          metric: 'memory_used',
          label: 'Used',
          longLabel: 'Memory Used',
        },
        disk_used_percent: {
          ...metricTypes.percent,
          metric: 'disk_used_percent',
          label: 'Used',
          longLabel: 'Disk Used %',
        },
        disk_io_in: {
          ...metricTypes.throughput,
          metric: 'disk_io_in',
          label: 'Write',
          longLabel: 'Disk IO Write',
        },
        disk_io_out: {
          ...metricTypes.throughput,
          metric: 'disk_io_out',
          label: 'Read',
          longLabel: 'Disk IO Read',
        },
        disk_io_read: {
          ...metricTypes.iops,
          metric: 'disk_io_read',
          label: 'Read',
          longLabel: 'Disk IOPS Read',
        },
        disk_io_write: {
          ...metricTypes.iops,
          metric: 'disk_io_write',
          label: 'Write',
          longLabel: 'Disk IOPS Write',
        },
        nic_byte_in: {
          ...metricTypes.throughput,
          metric: 'nic_byte_in',
          label: 'Write',
          longLabel: 'LAN Write',
        },
        nic_byte_out: {
          ...metricTypes.throughput,
          metric: 'nic_byte_out',
          label: 'Read',
          longLabel: 'LAN Read',
        },
        nic_byte_in_usage_percent: {
          ...metricTypes.percent,
          metric: 'nic_byte_in_usage_percent',
          label: 'Write',
          longLabel: 'LAN Write %',
        },
        nic_byte_out_usage_percent: {
          ...metricTypes.percent,
          metric: 'nic_byte_out_usage_percent',
          label: 'Read',
          longLabel: 'LAN Read %',
        },
        nic_pkg_send: {
          ...metricTypes.iops,
          metric: 'nic_pkg_send',
          label: 'Sent',
          longLabel: 'Packets Sent',
        },
        nic_pkg_rcv: {
          ...metricTypes.iops,
          metric: 'nic_pkg_rcv',
          label: 'Received',
          longLabel: 'Packets Received',
        },
        domu_cpu_cores: {
          ...metricTypes.cpu_core,
          metric: 'domu_cpu_cores',
          label: 'DomU Cores',
          longLabel: 'DomU CPU Cores',
        },
        domu_cpu_speed_total: {
          ...metricTypes.cpu_ghz,
          metric: 'domu_cpu_speed_total',
          label: 'DomU Speed',
          longLabel: 'DomU CPU Speed Total',
        },
        cpu_speed_total: {
          ...metricTypes.cpu_ghz,
          metric: 'cpu_speed_total',
          label: 'Speed',
          longLabel: 'CPU Speed Total',
        },
        vm_nic_byte_in: {
          ...metricTypes.throughput,
          metric: 'vm_nic_byte_in',
          label: 'VM Write',
          longLabel: 'VM LAN Write',
        },
        vm_nic_byte_out: {
          ...metricTypes.throughput,
          metric: 'vm_nic_byte_out',
          label: 'VM Read',
          longLabel: 'VM LAN Read',
        },
        vm_disk_io_in: {
          ...metricTypes.throughput,
          metric: 'vm_disk_io_in',
          label: 'VM Write',
          longLabel: 'VM Disk IO Write',
        },
        vm_disk_io_out: {
          ...metricTypes.throughput,
          metric: 'vm_disk_io_out',
          label: 'VM Read',
          longLabel: 'VM Disk IO Read',
        },
        disk_total: {
          ...metricTypes.memory,
          metric: 'disk_total',
          label: 'Total',
          longLabel: 'Disk Total',
        },
        memory_swap_size: {
          ...metricTypes.memory,
          metric: 'memory_swap_size',
          label: 'Swap',
          longLabel: 'Memory Swap Size',
        },
        nic_drop_percent: {
          ...metricTypes.percent,
          metric: 'nic_drop_percent',
          label: 'Drop',
          longLabel: 'LAN Drop %',
        },
        nic_pkg_rx_drop_speed: {
          ...metricTypes.iops,
          metric: 'nic_pkg_rx_drop_speed',
          label: 'Rx Drop',
          longLabel: 'Packet Rx Drop Speed',
        },
        nic_pkg_tx_drop_speed: {
          ...metricTypes.iops,
          metric: 'nic_pkg_tx_drop_speed',
          label: 'Tx Drop',
          longLabel: 'Packet Tx Drop Speed',
        },
        vm_memory_free: {
          ...metricTypes.memory,
          metric: 'vm_memory_free',
          label: 'VM Free',
          longLabel: 'VM Memory Free',
        },
        vm_memory_total: {
          ...metricTypes.memory,
          metric: 'vm_memory_total',
          label: 'VM Total',
          longLabel: 'VM Memory Total',
        },
        vm_memory_used_percent: {
          ...metricTypes.percent,
          metric: 'vm_memory_used_percent',
          label: 'VM Used',
          longLabel: 'VM Memory Used %',
        },
        vm_running_count: {
          ...metricTypes.cpu_core,
          metric: 'vm_running_count',
          label: 'Running',
          longLabel: 'VMs Running',
        },
        // Only available on the /hosts listing snapshot, never as curve-data.
        vm_count: {
          ...metricTypes.load,
          metric: 'vm_count',
          label: 'VMs',
          longLabel: 'VM Count',
        },
        running_time: {
          ...metricTypes.duration,
          metric: 'running_time',
          label: 'Uptime',
          longLabel: 'Host Uptime',
        },
        cpu_mux_ratio: {
          ...metricTypes.percent,
          metric: 'cpu_mux_ratio',
          label: 'CPU',
          longLabel: 'CPU Overcommitment Ratio',
        },
        memory_mux_ratio: {
          ...metricTypes.percent,
          metric: 'memory_mux_ratio',
          label: 'Memory',
          longLabel: 'Memory Overcommitment Ratio',
        },
        // Semantics vs. cpu_mux_ratio/memory_mux_ratio unconfirmed against the
        // vendor OM API docs (see FusionCompute.ts) - kept separate pending
        // verification, unit defaulted to a plain ratio.
        cpu_overcommitment_ratio: {
          ...metricTypes.ratio,
          metric: 'cpu_overcommitment_ratio',
          label: 'CPU',
          longLabel: 'CPU Overcommitment Ratio (raw)',
        },
        memory_overcommitment_ratio: {
          ...metricTypes.ratio,
          metric: 'memory_overcommitment_ratio',
          label: 'Memory',
          longLabel: 'Memory Overcommitment Ratio (raw)',
        },
      },
      overview: {
        sections: {
          configuration: {
            'System': {
              keys: ['cpu_model', 'cpu_count', 'memory_total', 'status', 'ip_address', 'mac_address', 'version']
            }
          },
        },
        graphs: [
          {
            label: 'CPU %',
            partialMetrics: [{
              metric: 'cpu_utilization_percent',
              type: 'line',
              stacked: false,
              color: Color.palette.redDark
            }],
          },
          {
            label: 'Memory %',
            partialMetrics: [{
              metric: 'memory_used_percent',
              type: 'line',
              stacked: false,
              color: Color.palette.redDark
            }],
          },
          {
            label: 'Overcommitment Ratio %',
            partialMetrics: [{
              metric: 'cpu_mux_ratio',
              type: 'line',
              stacked: false,
              order: -1,
              color: Color.metric.primary
            }, {
              metric: 'memory_mux_ratio',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.palette.redDark
            }],
          },
          {
            label: 'Capacity %',
            partialMetrics: [{
              metric: 'disk_used_percent',
              type: 'line',
              stacked: false,
              color: Color.palette.redDark
            }],
          },
          {
            label: 'Disk IO',
            partialMetrics: [{
              metric: 'disk_io_in',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.metric.write
            }, {
              metric: 'disk_io_out',
              type: 'line',
              stacked: false,
              order: -1,
              color: Color.metric.read
            }],
          },
          {
            label: 'LAN',
            partialMetrics: [{
              metric: 'nic_byte_in',
              type: 'line',
              stacked: false,
              order: -1,
              color: Color.metric.read
            }, {
              metric: 'nic_byte_out',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.metric.write
            }],
          },
          {
            label: 'Dropped Packets',
            partialMetrics: [{
              metric: 'nic_pkg_rx_drop_speed',
              type: 'line',
              stacked: false,
              order: -1,
              color: Color.metric.read
            }, {
              metric: 'nic_pkg_tx_drop_speed',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.metric.write
            }],
          },
        ],
        configurationTable: {
          label: 'VM Configuration',
          subsystem: 'vm',
          properties: ['status', 'ip_address', 'mac_address', 'cpu_quantity', 'memory_actual', 'os']
        },
        performanceTable: {
          label: 'VM Utilization (for selected time period on the top right)',
          subsystem: 'vm',
          metrics: ['cpu_utilization_percent', 'memory_used_percent', 'nic_byte_in', 'nic_byte_out'],
        }
      },
      heatmap: [{
        label: 'CPU',
        key: 'cpu_utilization_percent',
        percent: 'cpu_utilization_percent'
      },
      {
        label: 'Memory',
        key: 'memory_used_percent',
        percent: 'memory_used_percent'
      }],
    },
    vm: {
      label: 'VM',
      aliases: true,
      customLinks: true,
      configuration: {
        status: {
          label: 'Status',
          detection: true,
        },
        ip_address: {
          label: 'IP Address',
          detection: true,
        },
        mac_address: {
          label: 'MAC Address',
          detection: true,
        },
        cpu_quantity: {
          label: 'vCPU',
          decimal: 0,
          detection: true,
        },
        memory_actual: {
          label: 'Memory',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
          detection: true,
        },
        os: {
          label: 'OS',
          detection: true,
        },
        snapshot_count: {
          label: 'Snapshots',
          decimal: 0,
        },
        dr_status: {
          label: 'DR Status',
        },
        rpo_status: {
          label: 'RPO Status',
        },
        init_sync_status: {
          label: 'Initial Sync Status',
        },
        group: {
          label: 'Group',
        },
        tools_version: {
          label: 'Tools Version',
        },
        pv_driver_status: {
          label: 'PV Driver Status',
        },
        tools_install_status: {
          label: 'Tools Install Status',
        },
        is_template: {
          label: 'Template',
        },
        is_link_clone: {
          label: 'Link Clone',
        },
        create_time: {
          label: 'Created',
        },
      },
      metrics: {
        cpu_utilization_percent: {
          ...metricTypes.percent,
          metric: 'cpu_utilization_percent',
          label: 'Usage',
          longLabel: 'CPU Usage %',
        },
        cpu_utilization_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_utilization_cores',
          label: 'Usage',
          longLabel: 'CPU Usage',
        },
        cpu_quantity: {
          ...metricTypes.cpu_core,
          metric: 'cpu_quantity',
          label: 'vCPU',
          longLabel: 'vCPU Quantity',
        },
        cores_per_socket: {
          ...metricTypes.cpu_core,
          metric: 'cores_per_socket',
          label: 'Cores/Socket',
          longLabel: 'Cores per Socket',
        },
        cpu_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_cores',
          label: 'Cores',
          longLabel: 'CPU Cores',
        },
        memory_used_percent: {
          ...metricTypes.percent,
          metric: 'memory_used_percent',
          label: 'Used',
          longLabel: 'Memory Used %',
        },
        memory_total: {
          ...metricTypes.memory,
          metric: 'memory_total',
          label: 'Total',
          longLabel: 'Memory Total',
        },
        disk_used_percent: {
          ...metricTypes.percent,
          metric: 'disk_used_percent',
          label: 'Used',
          longLabel: 'Disk Used %',
        },
        disk_io_in: {
          ...metricTypes.throughput,
          metric: 'disk_io_in',
          label: 'Write',
          longLabel: 'Disk IO Write',
        },
        disk_io_out: {
          ...metricTypes.throughput,
          metric: 'disk_io_out',
          label: 'Read',
          longLabel: 'Disk IO Read',
        },
        disk_req_in: {
          ...metricTypes.iops,
          metric: 'disk_req_in',
          label: 'Write',
          longLabel: 'Disk Requests Write',
        },
        disk_req_out: {
          ...metricTypes.iops,
          metric: 'disk_req_out',
          label: 'Read',
          longLabel: 'Disk Requests Read',
        },
        disk_rd_ios: {
          ...metricTypes.iops,
          metric: 'disk_rd_ios',
          label: 'Read',
          longLabel: 'Disk Read IOs',
        },
        disk_wr_ios: {
          ...metricTypes.iops,
          metric: 'disk_wr_ios',
          label: 'Write',
          longLabel: 'Disk Write IOs',
        },
        disk_iord_ticks: {
          ...metricTypes.latency,
          metric: 'disk_iord_ticks',
          label: 'Read',
          longLabel: 'Disk Read Latency',
        },
        disk_iowr_ticks: {
          ...metricTypes.latency,
          metric: 'disk_iowr_ticks',
          label: 'Write',
          longLabel: 'Disk Write Latency',
        },
        disk_rd_sectors: {
          ...metricTypes.throughput,
          metric: 'disk_rd_sectors',
          label: 'Read',
          longLabel: 'Disk Read Sectors',
        },
        disk_wr_sectors: {
          ...metricTypes.throughput,
          metric: 'disk_wr_sectors',
          label: 'Write',
          longLabel: 'Disk Write Sectors',
        },
        disk_tot_ticks: {
          ...metricTypes.latency,
          metric: 'disk_tot_ticks',
          label: 'Total',
          longLabel: 'Disk Total Latency',
        },
        nic_byte_in: {
          ...metricTypes.throughput,
          metric: 'nic_byte_in',
          label: 'Write',
          longLabel: 'LAN Write',
        },
        nic_byte_out: {
          ...metricTypes.throughput,
          metric: 'nic_byte_out',
          label: 'Read',
          longLabel: 'LAN Read',
        },
        nic_byte_in_out: {
          ...metricTypes.throughput,
          metric: 'nic_byte_in_out',
          label: 'Total',
          longLabel: 'LAN Total',
        },
        nic_rx_drop_pkt_speed: {
          ...metricTypes.iops,
          metric: 'nic_rx_drop_pkt_speed',
          label: 'Rx Drop',
          longLabel: 'Rx Dropped Packet Speed',
        },
        nic_tx_drop_pkt_speed: {
          ...metricTypes.iops,
          metric: 'nic_tx_drop_pkt_speed',
          label: 'Tx Drop',
          longLabel: 'Tx Dropped Packet Speed',
        },
        cpu_time_system_usage_percent: {
          ...metricTypes.percent,
          metric: 'cpu_time_system_usage_percent',
          label: 'System',
          longLabel: 'CPU Time System Usage %',
        },
        cpu_time_user_usage_percent: {
          ...metricTypes.percent,
          metric: 'cpu_time_user_usage_percent',
          label: 'User',
          longLabel: 'CPU Time User Usage %',
        },
        cpu_time_wait_usage_percent: {
          ...metricTypes.percent,
          metric: 'cpu_time_wait_usage_percent',
          label: 'Wait',
          longLabel: 'CPU Time Wait Usage %',
        },
        // Unit unconfirmed against the vendor OM API docs (see FusionCompute.ts) -
        // defaulted to percent pending verification since it's the most likely unit.
        cpu_utilization_in_host: {
          ...metricTypes.percent,
          metric: 'cpu_utilization_in_host',
          label: 'In Host',
          longLabel: 'CPU Usage In Host',
        },
        memory_buffer: {
          ...metricTypes.memory,
          metric: 'memory_buffer',
          label: 'Buffer',
          longLabel: 'Memory Buffer',
        },
        memory_cache: {
          ...metricTypes.memory,
          metric: 'memory_cache',
          label: 'Cache',
          longLabel: 'Memory Cache',
        },
        memory_free: {
          ...metricTypes.memory,
          metric: 'memory_free',
          label: 'Free',
          longLabel: 'Memory Free',
        },
        memory_used: {
          ...metricTypes.memory,
          metric: 'memory_used',
          label: 'Used',
          longLabel: 'Memory Used',
        },
        // Distinct field from memory_total in the JSON catalog - semantics
        // vs. memory_total unconfirmed, kept separate pending verification.
        memory_size: {
          ...metricTypes.memory,
          metric: 'memory_size',
          label: 'Size',
          longLabel: 'Memory Size',
        },
        nic_drop_percent: {
          ...metricTypes.percent,
          metric: 'nic_drop_percent',
          label: 'Drop',
          longLabel: 'LAN Drop %',
        },
        nic_rx_drop_pkts: {
          ...metricTypes.iops,
          metric: 'nic_rx_drop_pkts',
          label: 'Rx Drop',
          longLabel: 'Rx Dropped Packets',
        },
        nic_tx_drop_pkts: {
          ...metricTypes.iops,
          metric: 'nic_tx_drop_pkts',
          label: 'Tx Drop',
          longLabel: 'Tx Dropped Packets',
        },
        swap_free: {
          ...metricTypes.memory,
          metric: 'swap_free',
          label: 'Free',
          longLabel: 'Swap Free',
        },
        swap_total: {
          ...metricTypes.memory,
          metric: 'swap_total',
          label: 'Total',
          longLabel: 'Swap Total',
        },
        swap_used: {
          ...metricTypes.memory,
          metric: 'swap_used',
          label: 'Used',
          longLabel: 'Swap Used',
        },
        vm_core_usage_percent: {
          ...metricTypes.percent,
          metric: 'vm_core_usage_percent',
          label: 'Core Usage',
          longLabel: 'VM Core Usage %',
        },
      },
      overview: {
        sections: {
          configuration: {
            'System': {
              keys: ['cpu_quantity', 'memory_actual', 'os', 'ip_address', 'mac_address', 'status']
            }
          },
        },
        graphs: [
          {
            label: 'CPU %',
            partialMetrics: [{
              metric: 'cpu_utilization_percent',
              type: 'line',
              stacked: false,
              color: Color.metric.primary
            }],
          },
          {
            label: 'Memory %',
            partialMetrics: [{
              metric: 'memory_used_percent',
              type: 'line',
              stacked: false,
              color: Color.metric.primary
            }],
          },
          {
            label: 'Capacity %',
            partialMetrics: [{
              metric: 'disk_used_percent',
              type: 'line',
              stacked: false,
              color: Color.metric.primary
            }],
          },
          {
            label: 'Disk IO',
            partialMetrics: [{
              metric: 'disk_io_in',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.metric.write
            }, {
              metric: 'disk_io_out',
              type: 'line',
              stacked: false,
              order: -1,
              color: Color.metric.read
            }],
          },
          {
            label: 'Disk Latency',
            partialMetrics: [{
              metric: 'disk_iord_ticks',
              type: 'line',
              stacked: false,
              order: -1,
              color: Color.metric.read
            }, {
              metric: 'disk_iowr_ticks',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.metric.write
            }],
          },
          {
            label: 'LAN',
            partialMetrics: [{
              metric: 'nic_byte_in',
              type: 'line',
              stacked: false,
              order: -1,
              color: Color.metric.write
            }, {
              metric: 'nic_byte_out',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.metric.read
            }],
          },
          {
            label: 'Dropped Packets',
            partialMetrics: [{
              metric: 'nic_rx_drop_pkts',
              type: 'line',
              stacked: false,
              order: -1,
              color: Color.metric.read
            }, {
              metric: 'nic_tx_drop_pkts',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.metric.write
            }],
          },
        ]
      },
      top: {
        'CPU': ['cpu_utilization_percent'],
        'Memory': ['memory_used_percent'],
        'IO': ['disk_io_in', 'disk_io_out'],
        'LAN': ['nic_byte_in', 'nic_byte_out']
      },
      advisor: {
        metrics: ['memory_used'],
      },
      heatmap: [{
        label: 'CPU',
        key: 'cpu_utilization_percent',
        percent: 'cpu_utilization_percent'
      },
      {
        label: 'Memory',
        key: 'memory_used_percent',
        percent: 'memory_used_percent'
      }],
    },
    datastore: {
      label: 'Datastore',
      configuration: {
        type: {
          label: 'Type',
        },
        physical_size: {
          label: 'Physical Size',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
          detection: true,
        },
        cluster_size: {
          label: 'Cluster Size',
        },
        storage_unit_name: {
          label: 'Storage Unit',
        },
        host_connect_protocols: {
          label: 'Connect Protocols',
        },
        lock_type: {
          label: 'Lock Type',
        },
        refresh_time: {
          label: 'Refresh Time',
        },
      },
      prediction: {
        capacity: {
          free: 'free',
          used: 'used',
          total: 'total',
          tabName: 'Capacity %'
        },
      },
      metrics: {
        used: {
          ...metricTypes.capacity,
          metric: 'used',
          label: 'Used',
          longLabel: 'Capacity Used',
        },
        free: {
          ...metricTypes.capacity,
          metric: 'free',
          label: 'Free',
          longLabel: 'Capacity Free',
        },
        total: {
          ...metricTypes.capacity,
          metric: 'total',
          label: 'Total',
          longLabel: 'Capacity Total',
        },
        capacity_used_percent: {
          ...metricTypes.percent,
          metric: 'capacity_used_percent',
          label: 'Used',
          longLabel: 'Capacity Used %',
        },
        read_per_second: {
          ...metricTypes.throughput,
          metric: 'read_per_second',
          label: 'Read',
        },
        write_per_second: {
          ...metricTypes.throughput,
          metric: 'write_per_second',
          label: 'Write',
        },
        await: {
          ...metricTypes.latency,
          metric: 'await',
          label: 'Await',
          longLabel: 'IO Await',
        },
        svctm: {
          ...metricTypes.latency,
          metric: 'svctm',
          label: 'Service Time',
          longLabel: 'Service Time',
        },
        latency: {
          ...metricTypes.latency,
          metric: 'latency',
          label: 'Latency',
          longLabel: 'Latency Total',
        },
        // Only available on the /datastores listing snapshot, never as curve-data.
        actual_capacity: {
          ...metricTypes.capacity,
          metric: 'actual_capacity',
          label: 'Actual Total',
          longLabel: 'Capacity',
        },
        actual_free: {
          ...metricTypes.capacity,
          metric: 'actual_free',
          label: 'Free',
          longLabel: 'Physical Free',
        },
        thin_rate: {
          ...metricTypes.percent,
          metric: 'thin_rate',
          label: 'Thin Rate',
          longLabel: 'Thin Provisioning Rate',
        },
      },
      overview: {
        sections: {},
        graphs: [
          {
            label: 'Capacity',
            partialMetrics: [{
              metric: 'used',
              type: 'area',
              stacked: true,
              color: Color.metric.used,
              order: 0
            }, {
              metric: 'free',
              type: 'area',
              stacked: true,
              color: Color.metric.free,
              order: 1,
            }, {
              metric: 'total',
              type: 'line',
              stacked: false,
              color: Color.metric.total,
              order: 2
            }],
          },
          {
            label: 'Actual Physical Capacity',
            partialMetrics: [{
              metric: 'actual_free',
              type: 'area',
              stacked: true,
              color: Color.metric.free,
              order: 1,
            }, {
              metric: 'actual_capacity',
              type: 'line',
              stacked: false,
              color: Color.metric.total,
              order: 2
            }],
          },
          {
            label: 'Thin Provisioning Rate %',
            partialMetrics: [{
              metric: 'thin_rate',
              type: 'line',
              stacked: false,
              color: Color.palette.redDark
            }],
          },
          {
            label: 'Throughput',
            partialMetrics: [{
              metric: 'read_per_second',
              type: 'line',
              stacked: false,
              order: -1,
              color: Color.metric.read
            }, {
              metric: 'write_per_second',
              type: 'line',
              stacked: false,
              order: 1,
              color: Color.metric.write
            }],
          },
          {
            label: 'Latency',
            partialMetrics: [{
              metric: 'await',
              type: 'line',
              stacked: false,
              color: Color.metric.primary
            }, {
              metric: 'svctm',
              type: 'line',
              stacked: false,
              color: Color.metric.secondary
            }],
          },
        ],
      },
      heatmap: [{
        label: 'Capacity',
        key: 'used',
        total: 'total',
        free: 'free'
      }],
    },
    network: {
      label: 'Network',
      excludedTools: {
        all: true
      },
      configuration: {
        type: {
          label: 'Type',
          valueMap: FUSIONCOMPUTE_NETWORK_TYPE_LABELS,
        },
        mtu: {
          label: 'MTU',
          unit: UNIT.bytes,
          decimal: 0,
          detection: true,
        },
        port_group_count: {
          label: 'Port Groups',
          decimal: 0,
          detection: true,
        },
        igmp_snooping: {
          label: 'IGMP Snooping',
        },
        qos_type: {
          label: 'QoS Type',
        },
      },
    },
  },
};
