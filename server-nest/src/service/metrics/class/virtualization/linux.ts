import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";
import { ITechnologyHwType } from '../../Classes';
import { metricTypes } from '../../Definitions';
import { Color } from "@const/color.constants";
import { MenuLink } from "@dto/menuResponse.dto";
import { IVirtualizationSubsystem } from './common/types';

export const linux: ITechnologyHwType<IVirtualizationSubsystem> = {
  label: 'OS Agent',
  //label: 'Linux',
  order: 55,
  cmdbConf: {
    excludedSubsystems: ["job", "wlm", "sea"]
  },
  subsystems: {
    group: {
      label: 'Linux Group',
      excludedTools: {
        all: true
      },
    },
    server: {
      label: 'Server',
      pingable: true,
      customLinks: true,
      aliases: true,
      prediction: {
        trendLevel: 'node',
        cpu: {
          metric: 'cpu_core',
          maxMetric: 'logical_processors',
        },
        memory: {
          metric: 'mem_used',
          maxMetric: 'mem_total',
        },
      },
      top: {
        'CPU': ['cpu_util'],
        'Memory': ['mem_used', "mem_util"],
        //'IO': ['read_iops', 'write_iops'],
        //'Data': ['read_data', 'write_data'],
        'LAN': ['send_bytes', 'received_bytes'],
      },
      advisor: {
        metrics: ['pgs1', 'pgs2', 'cpu_core', 'mem_used', 'mem_util', 'cpu_wait', 'pgs4'],
        summedMetrics:
        {
          pagingRate: ['pgs1', 'pgs2'], // these metrics must also be in metrics otherwise the whole generation fails
        },
      },
      heatmap: [{
        label: 'CPU',
        key: 'cpu_util',
        percent: 'cpu_util'
      },
      {
        label: 'Memory',
        key: 'mem_util',
        total: 'mem_total',
        used: 'mem_used'
      }],
      configuration: {
        version: {
          label: "Version",
          detection: true
        },
        model_name: {
          label: "Model name"
        },
        OS: {
          label: "OS",
          detection: true
        },
        architecture: {
          label: "Architecture"
        },
        cpu_count: {
          label: "CPU(s)",
          detection: true
        },
        threads_per_core: {
          label: "Thread(s) per core",
          wrappedLabel: "Thread(s)\nper core",
          detection: true
        },
        cores_per_socket: {
          label: "Core(s) per socket",
          wrappedLabel: "Core(s)\nper socket",
          detection: true
        },
        sockets: {
          label: "Sockets",
          detection: true
        },
        cpu_mhz: {
          label: "CPU MHz",
        },
        hypervisor_vendor: {
          label: "Hypervisor vendor",
          wrappedLabel: "Hypervisor\nvendor"
        },
        mem_total: {
          label: "Current Memory",
          wrappedLabel: "Current\nMemory\n",
          ...metricTypes.memory,
          decimal: 1,
          detection: true
        },
        ip_address: {
          label: "IP Address",
          detection: true
        },
        uptime: {
          label: "Uptime"
        },
        hostname: {
          label: "Hostname",
          detection: true
        },
        disk_space: {
          label: "Disk space",
          wrappedLabel: "Disk\nspace\n",
          ...metricTypes.memory,
          decimal: 1,
          detection: true
        },
      },
      template: {
        inheritFromSummary: true
      },
      overview: {
        // NOTE: used variants section = different overview for standalone LPAR
        sections: {
          configuration: {
            'System': { keys: ['OS', 'cpu_count', 'sockets', 'mem_total', 'disk_space', 'hypervisor_vendor'] },
            'CPU': { keys: ['model_name', 'threads_per_core', 'sockets', 'cores_per_socket', 'cpu_mhz', 'architecture'], collapse: true },
            'Network': { keys: ['ip_address'] },
            'Agent': { keys: ['version', 'uptime', 'hostname'] },
          },
          healthStatus: true,
        },
        graphs: [
          {
            label: "CPU core",
            partialMetrics: [
              {
                metric: 'cpu_core',
                type: 'line',
                color: Color.palette.redDark,
                stacked: false
              },
              {
                metric: 'logical_processors',
                type: 'line',
                color: Color.palette.black,
                stacked: false
              }
            ]
          },
          {
            label: "CPU OS",
            partialMetrics: [
              {
                metric: 'cpu_sys',
                type: 'line',
                color: Color.palette.blue,
                stacked: true,
                order: 0
              },
              {
                metric: 'cpu_usr',
                type: 'line',
                color: Color.palette.yellow,
                stacked: true,
                order: 1
              },
              {
                metric: 'cpu_wait',
                type: 'line',
                color: Color.palette.red,
                stacked: true,
                order: 2
              },
              {
                metric: 'cpu_stolen',
                type: 'line',
                color: Color.palette.blueDark,
                stacked: true,
                order: 3
              },
              {
                metric: 'cpu_idle',
                type: 'area',
                color: Color.palette.green,
                stacked: true,
                order: 4
              },
            ]
          },
          {
            label: "Memory",
            partialMetrics: [
              {
                metric: 'mem_used',
                type: 'area',
                color: Color.palette.red,
                stacked: true,
                order: 0
              },
              {
                metric: 'mem_fs_cache',
                type: 'area',
                color: Color.palette.blue,
                stacked: true,
                order: 1
              },
              {
                metric: 'mem_free',
                type: 'area',
                color: Color.palette.green,
                stacked: true,
                order: 2
              },
            ]
          },
          {
            label: "Paging",
            partialMetrics: [
              {
                metric: 'pgs2',
                type: 'line',
                color: Color.palette.blueDark,
                stacked: false
              },
              {
                metric: 'pgs1',
                type: 'line',
                order: -1,
                color: Color.palette.redDark,
                stacked: false
              }
            ]
          },
          {
            label: "IO",
            partialMetrics: [
              {
                metric: 'write_iops',
                type: 'line',
                color: Color.palette.blueDark,
                stacked: false
              },
              {
                metric: 'read_iops',
                type: 'line',
                order: -1,
                color: Color.palette.redDark,
                stacked: false
              }
            ]
          },
          {
            label: "Data",
            partialMetrics: [
              {
                metric: 'write_data',
                type: 'line',
                color: Color.palette.blueDark,
                stacked: false
              },
              {
                metric: 'read_data',
                type: 'line',
                order: -1,
                color: Color.palette.redDark,
                stacked: false
              }
            ]
          },
          {
            label: "Latency",
            partialMetrics: [
              {
                metric: 'write_latency',
                type: 'line',
                color: Color.palette.blueDark,
                stacked: false
              },
              {
                metric: 'read_latency',
                type: 'line',
                order: -1,
                color: Color.palette.redDark,
                stacked: false
              }
            ]
          },
          {
            label: "LAN",
            partialMetrics: [
              {
                metric: 'send_bytes',
                type: 'line',
                color: Color.palette.blueDark,
                stacked: false
              },
              {
                metric: 'received_bytes',
                type: 'line',
                order: -1,
                color: Color.palette.redDark,
                stacked: false
              }
            ]
          },
        ],
        variants: {
          "standalone-power-lpar": {
            // difference: no System section (only)
            // Section might change later (alternative todos: add skip empty/reuse shared graphs)
            sections: {
              configuration: {
                //'System': { keys: ['OS', 'cpu_count', 'sockets', 'mem_total', 'disk_space', 'hypervisor_vendor'] },
                'CPU': { keys: ['model_name', 'cpu_count', 'threads_per_core', 'sockets', 'cores_per_socket', 'cpu_mhz', 'architecture'] },
                'Network': { keys: ['ip_address'] },
                'Agent': { keys: ['version', 'uptime', 'hostname'] },
              },
            },
            graphs: [
              {
                label: "CPU core",
                partialMetrics: [
                  {
                    metric: 'cpu_core',
                    type: 'line',
                    color: Color.palette.redDark,
                    stacked: false
                  },
                  {
                    metric: 'logical_processors',
                    type: 'line',
                    color: Color.palette.black,
                    stacked: false
                  }
                ]
              },
              {
                label: "CPU OS",
                partialMetrics: [
                  {
                    metric: 'cpu_sys',
                    type: 'line',
                    color: Color.palette.blue,
                    stacked: true,
                    order: 0
                  },
                  {
                    metric: 'cpu_usr',
                    type: 'line',
                    color: Color.palette.yellow,
                    stacked: true,
                    order: 1
                  },
                  {
                    metric: 'cpu_wait',
                    type: 'line',
                    color: Color.palette.red,
                    stacked: true,
                    order: 2
                  },
                  {
                    metric: 'cpu_stolen',
                    type: 'line',
                    color: Color.palette.blueDark,
                    stacked: true,
                    order: 3
                  },
                  {
                    metric: 'cpu_idle',
                    type: 'area',
                    color: Color.palette.green,
                    stacked: true,
                    order: 4
                  },
                ]
              },
              {
                label: "Memory",
                partialMetrics: [
                  {
                    metric: 'mem_used',
                    type: 'area',
                    color: Color.palette.red,
                    stacked: true,
                    order: 0
                  },
                  {
                    metric: 'mem_fs_cache',
                    type: 'area',
                    color: Color.palette.blue,
                    stacked: true,
                    order: 1
                  },
                  {
                    metric: 'mem_free',
                    type: 'area',
                    color: Color.palette.green,
                    stacked: true,
                    order: 2
                  },
                ]
              },
              {
                label: "Paging",
                partialMetrics: [
                  {
                    metric: 'pgs2',
                    type: 'line',
                    color: Color.palette.blueDark,
                    stacked: false
                  },
                  {
                    metric: 'pgs1',
                    type: 'line',
                    order: -1,
                    color: Color.palette.redDark,
                    stacked: false
                  }
                ]
              },
              {
                label: "IO",
                partialMetrics: [
                  {
                    metric: 'write_iops',
                    type: 'line',
                    color: Color.palette.blueDark,
                    stacked: false
                  },
                  {
                    metric: 'read_iops',
                    type: 'line',
                    order: -1,
                    color: Color.palette.redDark,
                    stacked: false
                  }
                ]
              },
              {
                label: "Data",
                partialMetrics: [
                  {
                    metric: 'write_data',
                    type: 'line',
                    color: Color.palette.blueDark,
                    stacked: false
                  },
                  {
                    metric: 'read_data',
                    type: 'line',
                    order: -1,
                    color: Color.palette.redDark,
                    stacked: false
                  }
                ]
              },
              {
                label: "Latency",
                partialMetrics: [
                  {
                    metric: 'write_latency',
                    type: 'line',
                    color: Color.palette.blueDark,
                    stacked: false
                  },
                  {
                    metric: 'read_latency',
                    type: 'line',
                    order: -1,
                    color: Color.palette.redDark,
                    stacked: false
                  }
                ]
              },
              {
                label: "LAN",
                partialMetrics: [
                  {
                    metric: 'send_bytes',
                    type: 'line',
                    color: Color.palette.blueDark,
                    stacked: false
                  },
                  {
                    metric: 'received_bytes',
                    type: 'line',
                    order: -1,
                    color: Color.palette.redDark,
                    stacked: false
                  }
                ]
              },
            ],
          }
        },
      },
      excluded: {
        all: [
          'mem2',
          'mem4',
          'mem_fs_cache',
          'pgs3',
          'blocked_processes',
          'blocked_raw',
          'blocked_direct',
          'logical_processors',
          'wtsize',
          'send_bytes',
          'received_bytes',
          'san_send_bytes',
          'san_received_bytes',
          'ame_compres',
          'ame_deficit',
          'ame_ratio'
        ]
      },
      metrics: {
        cpu_util: { // Linux, Power, AIX
          ...metricTypes.percent,
          metric: 'cpu_util',
          longLabel: 'CPU OS',
          label: 'Usage',
          validFor: ['linux', 'power', 'aix']
        },
        cpu_core: { // Linux, Power, AIX
          ...metricTypes.cpu_core,
          metric: 'cpu_core',
          longLabel: 'CPU cores',
          label: 'Usage',
          validFor: ['linux', 'power', 'aix']
        },
        cpu_usr: { // Linux, Power, AIX
          ...metricTypes.percent,
          metric: 'cpu_usr',
          longLabel: 'CPU User',
          label: 'User',
          stackable: true,
          validFor: ['linux', 'power', 'aix']
        },
        cpu_sys: { // Linux, Power, AIX
          ...metricTypes.percent,
          metric: 'cpu_sys',
          longLabel: 'CPU System',
          label: 'System',
          stackable: true,
          validFor: ['linux', 'power', 'aix']
        },
        cpu_wait: { // Linux, Power, AIX
          ...metricTypes.percent,
          metric: 'cpu_wait',
          longLabel: 'CPU IO Wait',
          label: 'IO Wait',
          stackable: true,
          validFor: ['linux', 'power', 'aix']
        },
        cpu_idle: { // Linux, Power, AIX
          ...metricTypes.percent,
          metric: 'cpu_idle',
          longLabel: 'CPU Idle',
          label: 'Idle',
          stackable: true,
          validFor: ['linux', 'power', 'aix']
        },
        cpu_stolen: { // Linux, Power
          ...metricTypes.percent,
          metric: 'st_cpu',
          longLabel: 'CPU Stolen',
          label: 'Stolen',
          stackable: true,
          validFor: ['linux', 'power']
        },
        load_avrg: { // Linux, Power, AIX
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 1,
          metric: 'load_avrg',
          longLabel: 'Load Average',
          label: 'Load Average',
          color: Color.palette.brownDark,
          validFor: ['linux', 'power', 'aix']
        },
        load_avrg_perc: { // Linux, Power, AIX
          ...metricTypes.cpu_percent,
          metric: 'load_avrg_perc',
          longLabel: 'Load Average %',
          label: 'Load Average %',
          color: Color.palette.redDark,
          validFor: ['linux', 'power', 'aix']

        },
        cpu_physical: { // Power, AIX
          ...metricTypes.cpu_core,
          metric: 'cpu_physical',
          longLabel: 'CPU Phys',
          label: 'Phys',
          validFor: ['power', 'aix']
        },
        phys_processors: { // Power, AIX
          ...metricTypes.cpu_core,
          metric: 'phys_processors',
          longLabel: 'Phys Processors',
          label: 'PhysProc',
          validFor: ['power', 'aix']
        },
        send_bytes: { // Linux, Power, AIX
          ...metricTypes.throughput,
          metric: 'send_bytes',
          longLabel: 'Bytes Out',
          label: 'Out',
          validFor: ['linux', 'power', 'aix']
        },
        received_bytes: { // Linux, Power, AIX
          ...metricTypes.throughput,
          metric: 'received_bytes',
          longLabel: 'Bytes In',
          label: 'In',
          validFor: ['linux', 'power', 'aix']

        },
        mem_total: { // Linux, Power, AIX
          ...metricTypes.memory,
          metric: 'mem_total',
          longLabel: 'Memory Total',
          label: 'Total',
          defaultPrecision: 1,
          validFor: ['linux', 'power', 'aix']
        },
        mem2: { // Linux, Power, AIX
          ...metricTypes.memory,
          metric: 'mem2',
          label: 'Pinned',
          defaultPrecision: 1,
          validFor: ['linux', 'power', 'aix']
        },
        mem_free: { // Linux, Power, AIX
          ...metricTypes.memory,
          metric: 'mem_free',
          longLabel: 'Memory Free',
          label: 'Free',
          defaultPrecision: 1,
          color: Color.palette.green,
          validFor: ['linux', 'power', 'aix']
        },
        mem4: { // Linux, Power
          ...metricTypes.memory,
          metric: 'mem4',
          label: 'mem4',
          defaultPrecision: 1,
          validFor: ['linux', 'power']
        },
        mem_used: { // Linux, Power, AIX
          ...metricTypes.memory,
          metric: 'mem_used',
          longLabel: 'Memory Used',
          label: 'Used',
          defaultPrecision: 1,
          color: Color.palette.red,
          validFor: ['linux', 'power', 'aix']
        },
        mem_fs_cache: { // Linux, Power, AIX
          ...metricTypes.memory,
          metric: 'mem_fs_cache',
          label: 'FS Cache',
          defaultPrecision: 1,
          color: Color.palette.blue,
          validFor: ['linux', 'power', 'aix']
        },
        mem_util: { // Linux, Power, AIX
          ...metricTypes.percent,
          metric: 'mem_util',
          longLabel: 'Memory Used %',
          label: 'Memory %',
          validFor: ['linux', 'power', 'aix']
        },
        pgs1: { // Linux, Power, AIX
          ...metricTypes.throughput,
          metric: 'pgs1',
          label: 'Page In',
          validFor: ['linux', 'power', 'aix']
        },
        pgs2: { // Linux, Power, AIX
          ...metricTypes.throughput,
          metric: 'pgs2',
          label: 'Page Out',
          validFor: ['linux', 'power', 'aix']
        },
        pgs3: { // Linux, Power, AIX
          ...metricTypes.memory,
          metric: 'pgs3',
          label: 'Usage',
          longLabel: 'Page Usage',
          validFor: ['linux', 'power', 'aix']
        },
        pgs4: { // Linux, Power, AIX
          ...metricTypes.percent,
          metric: 'pgs4',
          label: 'Usage',
          longLabel: 'Page Usage %',
          validFor: ['linux', 'power', 'aix']
        },
        paging_usage_percent: { // Linux, Power, AIX
          ...metricTypes.percent,
          metric: 'paging_usage_percent',
          label: 'Usage Device %',
          longLabel: 'Page Usage Device %'
        },
        logical_processors: { // Linux, Power, AIX
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 1,
          metric: 'logical_processors',
          label: 'Virtual',
          color: Color.linux.processors,
          validFor: ['linux', 'power', 'aix']
        },
        blocked_processes: { // Linux, Power, AIX
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 1,
          metric: 'blocked_processes',
          label: 'Blocked Processes',
          color: Color.palette.blueDark,
          validFor: ['linux', 'power', 'aix']
        },
        blocked_raw: { // Power, AIX
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 1,
          metric: 'blocked_raw',
          label: 'Blocked Raw',
          color: Color.palette.greenDark,
          validFor: ['power', 'aix']
        },
        blocked_direct: { // Power, AIX
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 1,
          metric: 'blocked_direct',
          label: 'Blocked Direct IO',
          longLabel: 'Blocked Direct IO',
          color: Color.palette.orangeDark,
          validFor: ['power', 'aix']
        },
        read_iops: { // Linux, Power
          ...metricTypes.iops,
          metric: 'read_iops',
          longLabel: 'IO Read',
          label: 'Read',
          validFor: ['linux', 'power']
        },
        write_iops: { // Linux, Power
          ...metricTypes.iops,
          metric: 'write_iops',
          longLabel: 'IO Write',
          label: 'Write',
          defaultPrecision: 0,
          validFor: ['linux', 'power']
        },
        read_data: { // Linux, Power
          ...metricTypes.throughput,
          metric: 'read_data',
          longLabel: 'Data Read',
          label: 'Read',
          validFor: ['linux', 'power']
        },
        write_data: { // Linux, Power
          ...metricTypes.throughput,
          metric: 'write_data',
          longLabel: 'Data Write',
          label: 'Write',
          validFor: ['linux', 'power']
        },
        read_latency: { // Linux, Power
          ...metricTypes.latency,
          metric: 'read_latency',
          longLabel: 'Latency Read',
          label: 'Read',
          defaultPrecision: 1,
          validFor: ['linux', 'power']
        },
        write_latency: { // Linux, Power
          ...metricTypes.latency,
          metric: 'write_latency',
          longLabel: 'Latency Write',
          label: 'Write',
          defaultPrecision: 1,
          validFor: ['linux', 'power']
        },
        ame_compres: { // Power
          ...metricTypes.memory,
          metric: 'ame_compres',
          longLabel: 'Compressed Memory',
          label: 'Compressed Memory',
          defaultPrecision: 1,
          color: Color.palette.green,
          validFor: ['power']
        },
        ame_deficit: { // Power
          ...metricTypes.memory,
          metric: 'ame_deficit',
          label: 'Deficit Memory',
          defaultPrecision: 1,
          color: Color.palette.red,
          validFor: ['power']
        },
        ame_ratio: { // Power
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 1,
          metric: 'ame_ratio',
          label: 'Compression Ratio',
          color: Color.palette.black,
          validFor: ['power']
        },
        san_send_bytes: { // Linux, Power, AIX
          ...metricTypes.throughput,
          metric: 'san_send_bytes',
          longLabel: 'SAN Bytes Out',
          label: 'Out',
          validFor: ['linux', 'power', 'aix']
        },
        san_received_bytes: { // Linux, Power, AIX
          ...metricTypes.throughput,
          metric: 'san_received_bytes',
          longLabel: 'SAN Bytes In',
          label: 'In',
          validFor: ['linux', 'power', 'aix']
        },
        hit_percent: { // Linux
          ...metricTypes.percent,
          metric: 'hit_percent',
          label: 'Hit',
          color: Color.palette.red,
          validFor: ['linux']
        },
        ioh_percent: { // Linux
          ...metricTypes.percent,
          metric: 'ioh_percent',
          label: 'Ioh',
          color: Color.palette.blue,
          validFor: ['linux']
        },
        miss_percent: { // Linux
          ...metricTypes.percent,
          metric: 'miss_percent',
          label: 'Miss',
          color: Color.palette.green,
          validFor: ['linux']
        },
        l2hit_percent: { // Linux
          ...metricTypes.percent,
          metric: 'l2hit_percent',
          label: 'L2 Hit',
          color: Color.palette.yellow,
          validFor: ['linux']
        },
        l2miss_percent: { // Linux
          ...metricTypes.percent,
          metric: 'l2miss_percent',
          label: 'L2 Miss',
          color: Color.palette.purple,
          validFor: ['linux']
        },
        l2miss_pref: { // Linux
          ...metricTypes.percent,
          metric: 'l2miss_pref',
          label: 'L2 Miss Prefetch',
          color: Color.palette.black,
          validFor: ['linux']
        },
        psi_cpu_full: { // Linux, Power
          ...metricTypes.percent,
          metric: 'psi_cpu_full',
          label: 'CPU Full',
          longLabel: 'CPU Pressure Full',
          validFor: ['linux', 'power']
        },
        psi_cpu_some: { // Linux, Power
          ...metricTypes.percent,
          metric: 'psi_cpu_some',
          label: 'CPU Some',
          longLabel: 'CPU Pressure Some',
          validFor: ['linux', 'power']
        },
        psi_io_full: { // Linux, Power
          ...metricTypes.percent,
          metric: 'psi_io_full',
          label: 'IO Full',
          longLabel: 'IO Pressure Full',
          validFor: ['linux', 'power']
        },
        psi_io_some: { // Linux, Power
          ...metricTypes.percent,
          metric: 'psi_io_some',
          label: 'IO Some',
          longLabel: 'IO Pressure Some',
          validFor: ['linux', 'power']
        },
        psi_memory_full: { // Linux, Power
          ...metricTypes.percent,
          metric: 'psi_memory_full',
          label: 'Memory Full',
          longLabel: 'Memory Pressure Full',
          validFor: ['linux', 'power']
        },
        psi_memory_some: { // Linux, Power
          ...metricTypes.percent,
          metric: 'psi_memory_some',
          label: 'Memory Some',
          longLabel: 'Memory Pressure Some',
          validFor: ['linux', 'power']
        },
      },
    },
    job: {
      label: 'Job',
      excludedTools: {
        all: true
      },
      configuration: {
        ip: {
          label: "IP"
        },
      },
      metrics: {
        time_1_sec: { // Linux, Power, AIX
          ...metricTypes.cpu_core,
          metric: 'time_1_sec',
          label: 'time_1_sec',
          validFor: ['linux', 'power', 'aix']
        },
        time_difference: { // Linux, Power, AIX
          ...metricTypes.cpu_core,
          metric: 'time_difference',
          label: 'CPU',
          longLabel: 'CPU Usage',
          validFor: ['linux', 'power', 'aix']
        },
        rss: { // Linux, Power, AIX
          ...metricTypes.memory,
          defaultPrecision: 2,
          metric: 'rss',
          label: 'Used',
          longLabel: 'Memory Used',
          validFor: ['linux', 'power', 'aix']
        },
        vzs: { // Linux, Power, AIX
          ...metricTypes.memory,
          defaultPrecision: 2,
          metric: 'vzs',
          label: 'vzs',
          validFor: ['linux', 'power', 'aix']
        },
      },
    },
    wlm: {
      label: 'Wlm',
      excludedTools: {
        all: true
      },
      configuration: {
        ip: {
          label: "IP"
        },
      },
      metrics: {
        wlm_cpu: {
          ...metricTypes.cpu_percent,
          defaultPrecision: 2,
          metric: 'wlm_cpu',
          label: 'Class',
        },
        wlm_mem: {
          ...metricTypes.memory,
          defaultPrecision: 2,
          metric: 'wlm_mem',
          label: 'Class',
        },
        wlm_dkio: {
          ...metricTypes.cpu_percent,
          defaultPrecision: 2,
          metric: 'wlm_dkio',
          minY: undefined,
          label: 'Class'
        },
      },
    },
    lan: {
      label: 'LAN interface',
      excludedTools: {
        alerting: true,
        customGroup: true
      },
      configuration: {
        ip: {
          label: "IP"
        },
      },
      metrics: {
        recv_bytes: { // Linux, Power
          ...metricTypes.throughput,
          metric: 'recv_bytes',
          longLabel: 'LAN In',
          label: 'In',
          validFor: ['linux', 'power']
        },
        trans_bytes: { // Linux, Power
          ...metricTypes.throughput,
          metric: 'trans_bytes',
          longLabel: 'LAN Out',
          label: 'Out',
          validFor: ['linux', 'power']
        },
        recv_packets: { // Linux, Power
          ...metricTypes.packets_per_second,
          metric: 'recv_packets',
          longLabel: 'Packets In',
          label: 'In',
          defaultPrecision: 0,
          validFor: ['linux', 'power']
        },
        trans_packets: { // Linux, Power
          ...metricTypes.packets_per_second,
          metric: 'trans_packets',
          longLabel: 'Packets Out',
          label: 'Out',
          defaultPrecision: 0,
          validFor: ['linux', 'power'],
        },
        lan_error: { // Linux, Power
          metric: 'lan_error',
          label: 'Error',
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 1,
          validFor: ['linux', 'power'],
        },
      },
      cmdbConf: {
        parentSubsystem: ["server"]
      }
    },
    san: {
      label: 'SAN interface',
      excludedTools: {
        alerting: true,
        customGroup: true
      },
      configuration: {
        ip: {
          label: "IP"
        },
        wwn: {
          label: "WWN"
        }
      },
      cmdbConf: {
        parentSubsystem: ["server"]
      },
      metrics: {
        recv_bytes: { // Power
          ...metricTypes.throughput,
          metric: 'recv_bytes',
          longLabel: 'Data Read', // SAN Received bytes
          label: 'Read',
          validFor: ['power']
        },
        trans_bytes: { // Power
          ...metricTypes.throughput,
          metric: 'trans_bytes',
          longLabel: 'Data Write', // SAN Sent bytes
          label: 'Write',
          validFor: ['power']
        },
        iops_in: { // Power
          unit: UNIT.frames,
          shortcut: UNIT.frames,
          metric: 'iops_read',
          longLabel: 'Frames Read', //SAN Received IOPS
          label: 'Read',
          defaultPrecision: 0,
          validFor: ['power']
        },
        iops_out: { // Power
          unit: UNIT.frames,
          shortcut: UNIT.frames,
          metric: 'iops_write',
          longLabel: 'Frames Write', //SAN Send IOPS
          label: 'Write',
          defaultPrecision: 0,
          validFor: ['power']
        },
        san_error: { // Power
          metric: 'san_error',
          label: 'Error',
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 1,
          validFor: ['power']
        },
        resp_t_r: { // Power
          ...metricTypes.latency,
          metric: 'resp_t_r',
          longLabel: 'Latency Read',
          label: 'Read',
          validFor: ['power']
        },
        resp_t_w: { // Power
          ...metricTypes.latency,
          metric: 'resp_t_w',
          longLabel: 'Latency Write',
          label: 'Write',
          validFor: ['power']
        },
        rx_power: { // Power
          ...metricTypes.sfp_power,
          metric: 'rx_power',
          label: 'RX Power',
          validFor: ['power']
        },
        tx_power: { // Power
          ...metricTypes.sfp_power,
          metric: 'tx_power',
          label: 'TX Power',
          validFor: ['power']
        },
      },
    },
    sea: {
      label: 'SEA',
      excludedTools: {
        alerting: true,
        customGroup: true
      },
      configuration: {
        LocalPartitionLabel: {
          label: 'LPAR'
        },
        VirtualSwitchID: {
          label: 'Virtual Switch'
        },
        ip: {
          label: "IP"
        },
      },
      metrics: {
        recv_bytes: { // Power
          ...metricTypes.throughput,
          metric: 'recv_bytes',
          longLabel: 'Bytes In',
          label: 'In',
          validFor: ['power']
        },
        trans_bytes: { // Power
          ...metricTypes.throughput,
          metric: 'trans_bytes',
          longLabel: 'Bytes Out',
          label: 'Out',
          validFor: ['power']
        },
        recv_packets: { // Power
          ...metricTypes.packets_per_second,
          metric: 'recv_packets',
          longLabel: 'Packets In',
          label: 'In',
          defaultPrecision: 0,
          validFor: ['power']
        },
        trans_packets: { // Power
          ...metricTypes.packets_per_second,
          metric: 'trans_packets',
          longLabel: 'Packets Out',
          label: 'Out',
          defaultPrecision: 0,
          validFor: ['power']
        },
      },
    },
    fs: {
      label: 'FS',
      metrics: {
        fs_total: { // Linux, Power, AIX
          ...metricTypes.memory,
          metric: 'fs_total',
          label: 'Total',
          color: Color.palette.blue,
          validFor: ['linux', 'power', 'aix']
        },
        fs_used: { // Linux, Power, AIX
          ...metricTypes.memory,
          metric: 'fs_used',
          label: 'Used',
          color: Color.palette.green,
          validFor: ['linux', 'power', 'aix']
        },
        fs_available: { // Linux, Power, AIX
          ...metricTypes.memory,
          metric: 'fs_available',
          label: 'Available',
          color: Color.palette.red,
          validFor: ['linux', 'power', 'aix']
        },
        fs_usage: { // Linux, Power, AIX
          ...metricTypes.percent,
          metric: 'fs_usage',
          label: 'Usage',
          color: Color.palette.blue,
          validFor: ['linux', 'power', 'aix']
        },
      },
    },
    nfs_iostat: {
      label: 'NFS',
      metrics: {
        read_iops: { // Linux, Power
          ...metricTypes.iops,
          metric: 'read_iops',
          label: 'Read',
          color: Color.palette.red,
          validFor: ['linux', 'power']
        },
        read_data: { // Linux, Power
          ...metricTypes.throughput,
          metric: 'read_data',
          label: 'Read',
          color: Color.palette.red,
          validFor: ['linux', 'power']
        },
        read_retrans: { // Linux, Power
          metric: 'read_retrans',
          label: 'Read',
          longLabel: 'Retrans Read',
          color: Color.palette.red,
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 1,
          validFor: ['linux', 'power']
        },
        read_exec_ms: { // Linux, Power
          ...metricTypes.latency,
          metric: 'read_exec_ms',
          label: 'Read',
          longLabel: 'Exec Read',
          color: Color.palette.red,
          validFor: ['linux', 'power']
        },
        read_queue_ms: { // Linux, Power
          ...metricTypes.latency,
          metric: 'read_queue_ms',
          label: 'Read',
          longLabel: 'Queue Read',
          color: Color.palette.red,
          validFor: ['linux', 'power']
        },
        read_errors: { // Linux, Power
          ...metricTypes.percent,
          metric: 'read_errors',
          label: 'Read',
          longLabel: 'Errors Read',
          color: Color.palette.red,
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 1,
          validFor: ['linux', 'power']
        },
        write_iops: { // Linux, Power
          ...metricTypes.iops,
          metric: 'write_iops',
          label: 'Write',
          color: Color.palette.blue,
          validFor: ['linux', 'power']
        },
        write_data: { // Linux, Power
          ...metricTypes.throughput,
          metric: 'write_data',
          label: 'Write',
          color: Color.palette.blue,
          validFor: ['linux', 'power']
        },
        write_retrans: { // Linux, Power
          metric: 'write_retrans',
          label: 'Write',
          longLabel: 'Retrans Write',
          color: Color.palette.blue,
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 1,
          validFor: ['linux', 'power']
        },
        write_exec_ms: { // Linux, Power
          ...metricTypes.latency,
          metric: 'write_exec_ms',
          label: 'Write',
          longLabel: 'Exec Write',
          color: Color.palette.blue,
          validFor: ['linux', 'power']
        },
        write_queue_ms: { // Linux, Power
          ...metricTypes.latency,
          metric: 'write_queue_ms',
          label: 'Write',
          longLabel: 'Queue Write',
          color: Color.palette.blue,
          validFor: ['linux', 'power']
        },
        write_errors: { // Linux, Power
          metric: 'write_errors',
          label: 'Write',
          longLabel: 'Errors Write',
          color: Color.palette.blue,
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 1,
          validFor: ['linux', 'power']
        },
      },
    },
    zfs_pool: {
      label: 'ZFS Pool',
      metrics: {
        memory_size: { // Linux
          ...metricTypes.memory,
          metric: 'memory_size',
          label: 'Size',
          color: Color.palette.red,
          validFor: ['linux']
        },
        memory_allocated: { // Linux
          ...metricTypes.memory,
          metric: 'memory_allocated',
          label: 'Allocated',
          color: Color.palette.red,
          validFor: ['linux']
        },
        memory_free: { // Linux
          ...metricTypes.memory,
          metric: 'memory_free',
          label: 'Free',
          color: Color.palette.green,
          validFor: ['linux']
        },
        capacity_used_percent: { // Linux
          ...metricTypes.percent,
          metric: 'capacity_used_percent',
          label: 'Usage',
          color: Color.palette.red,
          validFor: ['linux']
        },
        fragmentation_percent: { // Linux
          ...metricTypes.percent,
          metric: 'fragmentation_percent',
          label: 'Usage',
          color: Color.palette.blue,
          validFor: ['linux']
        },
        read_iops: { // Linux
          ...metricTypes.iops,
          metric: 'read_iops',
          label: 'Read',
          color: Color.palette.red,
          validFor: ['linux']
        },
        read_data: { // Linux
          ...metricTypes.throughput,
          metric: 'read_data',
          label: 'Read',
          color: Color.palette.red,
          validFor: ['linux']
        },
        write_iops: { // Linux
          ...metricTypes.iops,
          metric: 'write_iops',
          label: 'Write',
          color: Color.palette.blue,
          validFor: ['linux']
        },
        write_data: { // Linux
          ...metricTypes.throughput,
          metric: 'write_data',
          label: 'Write',
          color: Color.palette.blue,
          validFor: ['linux']
        },
      },
    },
    zfs_volume: {
      label: 'ZFS Volume',
      metrics: {
        memory_allocated: { // Linux
          ...metricTypes.memory,
          metric: 'memory_allocated',
          label: 'Allocated',
          color: Color.palette.red,
          validFor: ['linux']
        },
        memory_free: { // Linux
          ...metricTypes.memory,
          metric: 'memory_free',
          label: 'Free',
          color: Color.palette.green,
          validFor: ['linux']
        },
        read_iops: { // Linux
          ...metricTypes.iops,
          metric: 'read_iops',
          label: 'Read',
          color: Color.palette.red,
          validFor: ['linux']
        },
        read_data: { // Linux
          ...metricTypes.throughput,
          metric: 'read_data',
          label: 'Read',
          color: Color.palette.red,
          validFor: ['linux']
        },
        write_iops: { // Linux
          ...metricTypes.iops,
          metric: 'write_iops',
          label: 'Write',
          color: Color.palette.blue,
          validFor: ['linux']
        },
        write_data: { // Linux
          ...metricTypes.throughput,
          metric: 'write_data',
          label: 'Write',
          color: Color.palette.blue,
          validFor: ['linux']
        },
      },
    },
    zfs_disk: {
      label: 'ZFS Disk',
      metrics: {
        read_iops: { // Linux
          ...metricTypes.iops,
          metric: 'read_iops',
          label: 'Read',
          color: Color.palette.red,
          validFor: ['linux']
        },
        read_data: { // Linux
          ...metricTypes.throughput,
          metric: 'read_data',
          label: 'Read',
          color: Color.palette.red,
          validFor: ['linux']
        },
        write_iops: { // Linux
          ...metricTypes.iops,
          metric: 'write_iops',
          label: 'Write',
          color: Color.palette.blue,
          validFor: ['linux']
        },
        write_data: { // Linux
          ...metricTypes.throughput,
          metric: 'write_data',
          label: 'Write',
          color: Color.palette.blue,
          validFor: ['linux']
        },
      },
    },
    pgs_device: {
      label: 'PGS Usage Device %',
      metrics: {
        paging_usage_percent: { // Linux, Power
          ...metricTypes.percent,
          metric: 'paging_usage_percent',
          label: 'Usage Device',
          color: Color.palette.red
        },
      },
    },
  },
  topology: {
    isRootLevel: true,
    menuItem: new MenuLink('Linux', 'linux' + '/topology', 'topology'),
    topologies: {
      'linux-disk-volume': {
        label: 'Disk - Volume',
        subsystems: ['server']
      },
      'linux-volume': {
        label: 'LVM',
        subsystems: ['server']
      },
      'linux-disk-volume-multipath': {
        label: 'Multipath',
        subsystems: ['server']
      }
    },
  }
};
