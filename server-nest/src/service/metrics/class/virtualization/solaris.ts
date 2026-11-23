import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";
import { ITechnologyHwType } from '../../Classes';
import { metricTypes } from '../../Definitions';
import { Color } from "@const/color.constants";
import { IVirtualizationSubsystem } from './common/types';

export const solaris: ITechnologyHwType<IVirtualizationSubsystem> = {
  label: 'Solaris',
  order: 19,
  subsystems: {
    cdom: {
      label: 'CDOM',
      heatmap: [{
        label: 'CPU',
        key: 'cpu_utilization',
        percent: 'cpu_utilization'
      }],
      top: {
        "CPU": ["cpu_utilization"]
      },
      configuration: {
        version: {
          label: "Version",
          detection: true
        },
        ip_address: {
          label: "IP Address",
        },
        uptime: {
          label: "Uptime"
        },
        cpu_count: {
          label: "vCPU"
        },
        mem_total: {
          label: "Current Memory",
          ...metricTypes.memory
        },
      },
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'Agent': { keys: ['version', 'cpu_count', 'uptime', 'mem_total'] },
            'Network': { keys: ['ip_address'] },
          },
        },
      },
      metrics: {
        cpu_utilization: {
          ...metricTypes.percent,
          metric: 'cpu_utilization',
          label: 'Usage',
        },
        memory_allocated: {
          ...metricTypes.memory,
          defaultPrecision: 1,
          metric: 'memory_allocated',
          label: 'Allocated memory',
        },
      },
    },
    ldom: {
      label: 'LDOM',
      heatmap: [{
        label: 'CPU',
        key: 'cpu_utilization',
        percent: 'cpu_utilization'
      }],
      top: {
        "CPU": ["cpu_utilization"]
      },
      configuration: {
        version: {
          label: "Version",
          detection: true
        },
        ip_address: {
          label: "IP Address",
        },
        uptime: {
          label: "Uptime",
        },
        cpu_count: {
          label: "vCPU"
        },
        mem_total: {
          label: "Current Memory",
          ...metricTypes.memory
        },
      },
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'Agent': { keys: ['version', 'cpu_count', 'uptime', 'mem_total'] },
            'Network': { keys: ['ip_address'] },
          },
        },
      },
      metrics: {
        cpu_utilization: {
          ...metricTypes.percent,
          metric: 'cpu_utilization',
          label: 'Usage',
        },
        memory_allocated: {
          ...metricTypes.memory,
          defaultPrecision: 1,
          metric: 'memory_allocated',
          label: 'Allocated memory',
        },
      },
    },
    sanldom: {
      label: 'SAN LDOM',
      parent: 'osagent',
      metrics: {
        bytes_read: {
          ...metricTypes.throughput,
          metric: 'bytes_read',
          longLabel: 'Data Read',
          label: 'Read',
        },
        bytes_write: {
          ...metricTypes.throughput,
          metric: 'bytes_write',
          longLabel: 'Data Write',
          label: 'Write',
        },
        io_read: {
          unit: UNIT.frames,
          shortcut: UNIT.frames,
          metric: 'io_read',
          longLabel: 'Frames Read',
          label: 'Read',
          defaultPrecision: 0
        },
        io_write: {
          unit: UNIT.frames,
          shortcut: UNIT.frames,
          metric: 'io_write',
          longLabel: 'Frames Write',
          label: 'Write',
          defaultPrecision: 0
        },
        resp_time: {
          ...metricTypes.latency,
          metric: 'resp_time',
          label: 'Latency',
        },
      },
    },
    sancdom: {
      label: 'SAN CDOM',
      parent: 'cdom',
      metrics: {
        bytes_read: {
          ...metricTypes.throughput,
          metric: 'bytes_read',
          longLabel: 'Data Read',
          label: 'Read',
        },
        bytes_write: {
          ...metricTypes.throughput,
          metric: 'bytes_write',
          longLabel: 'Data Write',
          label: 'Write',
        },
        io_read: {
          unit: UNIT.frames,
          shortcut: UNIT.frames,
          metric: 'io_read',
          longLabel: 'Frames Read',
          label: 'Read',
          defaultPrecision: 0
        },
        io_write: {
          unit: UNIT.frames,
          shortcut: UNIT.frames,
          metric: 'io_write',
          longLabel: 'Frames Write',
          label: 'Write',
          defaultPrecision: 0
        },
        resp_time: {
          ...metricTypes.latency,
          metric: 'resp_time',
          label: 'Latency',
        },
      },
    },
    osagent: {
      label: 'OS Agent',
      configuration: {
        version: { label: 'Version', detection: true },
        ip_address: { label: 'IP Address' },
        cpu_count: { label: 'vCPU' },
        uptime: { label: 'Uptime' },
        mem_total: { label: 'Current Memory', ...metricTypes.memory },
      },
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'Agent': { keys: ['version', 'cpu_count', 'uptime', 'mem_total'] },
            'Network': { keys: ['ip_address'] },
          },
        },
      },
      metrics: {
        cpu_idle: {
          ...metricTypes.percent,
          metric: 'cpu_idle',
          longLabel: 'CPU Idle',
          label: 'Idle',
        },
        cpu_system: {
          ...metricTypes.percent,
          metric: 'cpu_system',
          longLabel: 'CPU System',
          label: 'System',
        },
        cpu_user: {
          ...metricTypes.percent,
          metric: 'cpu_user',
          longLabel: 'CPU User',
          label: 'User',
        },
        cpu_wait: {
          ...metricTypes.percent,
          metric: 'cpu_wait',
          longLabel: 'CPU IO Wait',
          label: 'IO Wait',
        },
        mem_free: {
          ...metricTypes.memory,
          metric: 'mem_free',
          longLabel: 'Memory Free',
          label: 'Free',
          defaultPrecision: 1,
          color: Color.palette.green
        },
        mem_used: {
          ...metricTypes.memory,
          metric: 'mem_used',
          longLabel: 'Memory Used',
          label: 'Used',
          defaultPrecision: 1,
          color: Color.palette.red
        },
        mem_in_use_client: {
          ...metricTypes.memory,
          metric: 'mem_in_use_client',
          label: 'FS Cache',
          defaultPrecision: 1,
          color: Color.palette.blue
        },
        mem_percent: {
          ...metricTypes.percent,
          metric: 'mem_percent',
          label: 'Usage',
          defaultPrecision: 1,
          color: Color.palette.red
        },
        pgs1: {
          ...metricTypes.throughput,
          metric: 'pgs1',
          label: 'Page In',
        },
        pgs2: {
          ...metricTypes.throughput,
          metric: 'pgs2',
          label: 'Page Out',
        },
        pgs4: {
          ...metricTypes.percent,
          metric: 'pgs4',
          label: 'Usage',
          longLabel: 'Page Usage'
        },
        virtual_p: {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 1,
          metric: 'virtual_p',
          label: 'Logical Processors',
          color: Color.palette.black,
        },
        load: {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 1,
          metric: 'load',
          longLabel: 'Load Average',
          label: 'Load Average',
          color: Color.palette.red,
        },
        load_avrg_perc: {
          ...metricTypes.cpu_percent,
          metric: 'load_avrg_perc',
          longLabel: 'Load Average %',
          label: 'Load Average %',
          color: Color.palette.red,
        },
        blocked_p: {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 1,
          metric: 'blocked_p',
          label: 'Blocked Processes',
          color: Color.palette.blueDark,
        },
      },
    },
    netldom: {
      label: 'NET LDOM',
      parent: 'ldom',
      metrics: {
        read_bytes: {
          ...metricTypes.throughput,
          metric: 'read_bytes',
          label: 'Read',
        },
        write_bytes: {
          ...metricTypes.throughput,
          metric: 'write_bytes',
          label: 'Write',
        },
      },
    },
    netcdom: {
      label: 'NET CDOM',
      parent: 'cdom',
      metrics: {
        read_bytes: {
          ...metricTypes.throughput,
          metric: 'read_bytes',
          label: 'Read',
        },
        write_bytes: {
          ...metricTypes.throughput,
          metric: 'write_bytes',
          label: 'Write',
        },
      },
    },
    vnetldom: {
      label: 'VNET LDOM',
      parent: 'ldom',
      metrics: {
        read_bytes: {
          ...metricTypes.throughput,
          metric: 'read_bytes',
          label: 'Read',
        },
        write_bytes: {
          ...metricTypes.throughput,
          metric: 'write_bytes',
          label: 'Write',
        },
      },
    },
    vnetcdom: {
      label: 'VNET CDOM',
      parent: 'cdom',
      metrics: {
        read_bytes: {
          ...metricTypes.throughput,
          metric: 'read_bytes',
          label: 'Read',
        },
        write_bytes: {
          ...metricTypes.throughput,
          metric: 'write_bytes',
          label: 'Write',
        },
      },
    },
    pool: {
      label: 'Pool LDOM',
      parent: 'osagent',
      metrics: {
        size: {
          ...metricTypes.cpu_core,
          metric: 'size',
          label: 'Size CPU',
        },
        used: {
          ...metricTypes.cpu_core,
          metric: 'used',
          label: 'Used CPU',
        },
      },
    },
    pool_cdom: {
      label: 'Pool CDOM',
      parent: 'cdom',
      metrics: {
        size: {
          ...metricTypes.cpu_core,
          metric: 'size',
          label: 'Size CPU',
        },
        used: {
          ...metricTypes.cpu_core,
          metric: 'used',
          label: 'Used CPU',
        },
      },
    },
    zone: {
      label: 'Zone LDOM',
      parent: 'osagent',
      metrics: {
        cpu_used_in_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_used_in_cores',
          label: 'Usage',
        },
        cpu_used_in_perc: {
          ...metricTypes.percent,
          metric: 'cpu_used_in_perc',
          label: 'Usage',
          longLabel: 'CPU %',
        },
        total_memory: {
          ...metricTypes.memory,
          defaultPrecision: 1,
          metric: 'total_memory',
          label: 'Allocated memory',
        },
        used_memory: {
          ...metricTypes.memory,
          defaultPrecision: 1,
          metric: 'used_memory',
          label: 'Used memory',
        },
        memory_used_in_perc: {
          ...metricTypes.percent,
          metric: 'memory_used_in_perc',
          label: 'Usage',
          longLabel: 'Memory %',
        },
        net_used_in_perc: {
          ...metricTypes.percent,
          metric: 'net_used_in_perc',
          label: 'Usage %',
        },
      },
    },
    zone_cdom: {
      label: 'Zone CDOM',
      parent: 'cdom',
      metrics: {
        cpu_used_in_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_used_in_cores',
          label: 'Usage',
        },
        cpu_used_in_perc: {
          ...metricTypes.percent,
          metric: 'cpu_used_in_perc',
          label: 'Usage',
          longLabel: 'CPU %',
        },
        total_memory: {
          ...metricTypes.memory,
          defaultPrecision: 1,
          metric: 'total_memory',
          label: 'Allocated memory',
        },
        used_memory: {
          ...metricTypes.memory,
          defaultPrecision: 1,
          metric: 'used_memory',
          label: 'Used memory',
        },
        memory_used_in_perc: {
          ...metricTypes.percent,
          metric: 'memory_used_in_perc',
          label: 'Usage',
          longLabel: 'Memory %',
        },
        net_used_in_perc: {
          ...metricTypes.percent,
          metric: 'net_used_in_perc',
          label: 'Usage %',
        },
      },
    },
    osagent_zone: {
      label: 'Zone OS Agent',
      metrics: {
        cpu_idle: {
          ...metricTypes.percent,
          metric: 'cpu_idle',
          longLabel: 'CPU Idle',
          label: 'Idle',
        },
        cpu_system: {
          ...metricTypes.percent,
          metric: 'cpu_system',
          longLabel: 'CPU System',
          label: 'System',
        },
        cpu_user: {
          ...metricTypes.percent,
          metric: 'cpu_user',
          longLabel: 'CPU User',
          label: 'User',
        },
        cpu_wait: {
          ...metricTypes.percent,
          metric: 'cpu_wait',
          longLabel: 'CPU IO Wait',
          label: 'IO Wait',
        },
        mem_free: {
          ...metricTypes.memory,
          metric: 'mem_free',
          longLabel: 'Memory Free',
          label: 'Free',
          defaultPrecision: 1,
          color: Color.palette.green
        },
        mem_used: {
          ...metricTypes.memory,
          metric: 'mem_used',
          longLabel: 'Memory Used',
          label: 'Used',
          defaultPrecision: 1,
          color: Color.palette.red
        },
        mem_in_use_client: {
          ...metricTypes.memory,
          metric: 'mem_in_use_client',
          label: 'FS Cache',
          defaultPrecision: 1,
          color: Color.palette.blue
        },
        pgs1: {
          ...metricTypes.throughput,
          metric: 'pgs1',
          label: 'Page In',
        },
        pgs2: {
          ...metricTypes.throughput,
          metric: 'pgs2',
          label: 'Page Out',
        },
        pgs4: {
          ...metricTypes.percent,
          metric: 'pgs4',
          label: 'Usage',
          longLabel: 'Page Usage'
        },
        virtual_p: {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 1,
          metric: 'virtual_p',
          label: 'Logical Processors',
          color: Color.palette.black,
        },
        load: {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 1,
          metric: 'load',
          longLabel: 'Load Average',
          label: 'Load Average',
          color: Color.palette.red,
        },
        blocked_p: {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 1,
          metric: 'blocked_p',
          label: 'Blocked Processes',
          color: Color.palette.blueDark,
        },
        load_avrg_perc: {
          ...metricTypes.cpu_percent,
          metric: 'load_avrg_perc',
          longLabel: 'Load Average %',
          label: 'Load Average %',
          color: Color.palette.red,
        },
      },
    },
    fs: {
      label: 'FS',
      parent: 'cdom',
      metrics: {
        fs_total: {
          ...metricTypes.memory,
          metric: 'fs_total',
          label: 'Total',
          color: Color.palette.blue
        },
        fs_used: {
          ...metricTypes.memory,
          metric: 'fs_used',
          label: 'Used',
          color: Color.palette.green
        },
        fs_available: {
          ...metricTypes.memory,
          metric: 'fs_available',
          label: 'Available',
          color: Color.palette.red
        },
        fs_usage: {
          ...metricTypes.percent,
          metric: 'fs_usage',
          label: 'Usage',
          color: Color.palette.blue
        },
      },
    },
  },
};
