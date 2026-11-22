import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageConfigurations, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { defaultNoLatencyTemplate } from './common/shared';
import { storageTabs } from './common/tabs';

export const ddnintelliflash: ITechnologyHwType<IStorageSubsystem> = {
  label: "DDN Intelliflash",
  pages: [
    StoragePages.totals,
    StoragePages.configuration,
    StoragePages.capacity,
    StoragePages.healthStatus,
  ],
  subsystems: {
    device: {
      label: "Device",
      pingable: true,
      healthStatus: true,
      totals: {},
      single: {},
      configuration: {
        hostname: storageConfigurations.hostname,
        ip_address: storageConfigurations.ip_address,
        status: storageConfigurations.status,
        version: storageConfigurations.version,
        os: storageConfigurations.os,
        upServices: storageConfigurations.upServices,
        downServices: storageConfigurations.downServices

      },
      metrics: {
        io_rate: storageMetrics.io_rate,
        read_io: storageMetrics.read_io,
        write_io: storageMetrics.write_io,
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        capacity_total: storageMetrics.capacity_total,
        capacity_used: storageMetrics.capacity_used,
        capacity_used_percent: storageMetrics.capacity_used_percent,
        capacity_free: storageMetrics.capacity_free
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['hostname', 'version', 'os', 'upServices', 'downServices', '<vendor>'] },
            'Network': { keys: ['ip_address'] }
          },
          healthStatus: true,
          capacity: true,
          environment: ['sfa', 'exascaler']
        },
        simpleGraphs: [
          { metric: 'io_rate', label: 'IO Rate' },
          { metric: 'read_io', label: 'IO Read' },
          { metric: 'write_io', label: 'IO Write' },
          { metric: 'data_rate', label: 'Data Rate' },
          { metric: 'read', label: 'Data Read' },
          { metric: 'write', label: 'Data Write' }
        ]
      },
      template: defaultNoLatencyTemplate
    },
    node: {
      label: 'Node',
      totals: {
        capacity: {
          label: 'Capacity',
          tabs: {
            sum_capacity_system: storageTabs.totals.capacity.sum_system_capacity,
            system_capacity_total: storageTabs.totals.capacity.system_capacity_total,
            system_capacity_used: storageTabs.totals.capacity.system_capacity_used,
            system_capacity_used_percent: storageTabs.totals.capacity.system_used_percent,
            system_capacity_free: storageTabs.totals.capacity.system_capacity_free,
            sum_capacity_user: storageTabs.totals.capacity.sum_user_capacity,
            user_capacity_total: storageTabs.totals.capacity.user_capacity_total,
            user_capacity_used: storageTabs.totals.capacity.user_capacity_used,
            user_capacity_used_percent: storageTabs.totals.capacity.user_used_percent,
            user_capacity_free: storageTabs.totals.capacity.user_capacity_free,
          },
        },
        cpu: {
          label: 'CPU',
          tabs: {
            total: storageTabs.totals.cpu.sys,
          },
        },
        memory: {
          label: 'Memory',
          tabs: {
            sum_memory: storageTabs.totals.memory.sum_memory,
            memory_total: storageTabs.totals.memory.aggregated,
            memory_used: storageTabs.totals.memory.used,
            memory_free: storageTabs.totals.memory.free,
            memory_percent: storageTabs.totals.memory.memory
          },
        },
      },
      single: {
        sum_memory: storageTabs.single.memory.sum_memory,
        memory_used_percent: storageTabs.single.memory.memory,
        cpu_system: storageTabs.single.cpu.cpu_system,
        sum_system_capacity: storageTabs.single.capacity.sum_system_capacity,
        system_capacity_used_percent: storageTabs.single.capacity.system_capacity_used_percent,
        sum_user_capacity: storageTabs.single.capacity.sum_user_capacity,
        user_capacity_used_percent: storageTabs.single.capacity.user_used_percent,
      },
    },
    sfa: {
      label: 'SFA',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            aggregated: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write,
            total_b: storageTabs.totals.io.sum_io_b,
            aggregated_b: storageTabs.totals.io.aggregated_b,
            read_b: storageTabs.totals.io.read_b,
            write_b: storageTabs.totals.io.write_b,
          },
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: {
              ...storageTabs.totals.data.total,
              label: 'Aggregated',
            },
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
            total_b: storageTabs.totals.data.sum_data_b,
            aggregated_b: {
              ...storageTabs.totals.data.total_b,
              label: 'Aggregated Back-end',
            },
            read_b: storageTabs.totals.data.read_b,
            write_b: storageTabs.totals.data.write_b,
          },
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total_b,
            read: storageTabs.totals.resp_t.read_b,
            write: storageTabs.totals.resp_t.write_b,
          },
        },
        block_size: storagePages.totals.block_size,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        io_rate_b: storageTabs.single.io.io_rate_b,
        read_io_b: storageTabs.single.io.read_io_b,
        write_io_b: storageTabs.single.io.write_io_b,
        data_rate_b: storageTabs.single.data.data_rate_b,
        read_b: storageTabs.single.data.read_b,
        write_b: storageTabs.single.data.write_b,
        resp_t_b: storageTabs.single.resp_t.resp_t_b,
        resp_t_r_b: storageTabs.single.resp_t.resp_t_r_b,
        resp_t_w_b: storageTabs.single.resp_t.resp_t_w_b,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
      },
      configuration: {
        model: storageConfigurations.model,
        bios: storageConfigurations.bios,
        bmc_version: storageConfigurations.bmc_version,
        version: storageConfigurations.version,
        ctla: storageConfigurations.ctla,
        ctlb: storageConfigurations.ctlb,
        e_platform: storageConfigurations.e_platform,
        sfx_capable: storageConfigurations.sfx_capable,
        sfx_enabled: storageConfigurations.sfx_enabled
      },
    },
    pool: {
      label: 'Pool',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            free: storageTabs.totals.capacity.free,
          },
        },
        block_size: storagePages.totals.block_size,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
      },
    },
    volume: {
      label: 'Volume',
      parent: 'pool',
      top: {
        'IO': ['read_io', 'write_io', 'io_rate'],
        'Data': ['read', 'write', 'data_rate']
      },
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        capacity: {
          label: 'Capacity',
          tabs: {
            total: storageTabs.totals.capacity.total,
          },
        },
        block_size: storagePages.totals.block_size,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        capacity_total: storageTabs.single.capacity.capacity_total,
      },
    },
    drive: {
      label: "Drive",
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
      },
    },
    exascaler: {
      label: 'EXAScaler',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
          },
        },
        cpu: {
          label: 'CPU',
          tabs: {
            total: storageTabs.totals.cpu.sum_cpu_system_user,
            sys: storageTabs.totals.cpu.sys,
            user: storageTabs.totals.cpu.user
          }
        },
        memory: {
          label: 'Memory',
          tabs: {
            sum_memory: storageTabs.totals.memory.sum_memory,
            memory_total: storageTabs.totals.memory.aggregated,
            memory_used: storageTabs.totals.memory.used,
            memory_free: storageTabs.totals.memory.free,
            memory_percent: storageTabs.totals.memory.memory
          },
        },
        block_size: storagePages.totals.block_size,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        sum_memory: storageTabs.single.memory.sum_memory,
        memory_used_percent: storageTabs.single.memory.memory,
        cpu: storageTabs.single.cpu.sum_cpu_system_user,
        cpu_system: storageTabs.single.cpu.cpu_system,
        cpu_user: storageTabs.single.cpu.cpu_user,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
      },
      configuration: {
        ip_address: storageConfigurations.ip_address,
        version: storageConfigurations.version
      },
    },
    fs: {
      label: 'FS',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        capacity: {
          label: 'Capacity',
          tabs: {
            total: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
          },
        },
        block_size: storagePages.totals.block_size,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        data_read: storageTabs.single.data.read,
        data_write: storageTabs.single.data.write,
        capacity_used: storageTabs.single.capacity.capacity_used,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
      }
    },
    oss: {
      label: 'OSS',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
          },
        },
        cpu: {
          label: 'CPU',
          tabs: {
            total: storageTabs.totals.cpu.sum_cpu_system_user,
            sys: storageTabs.totals.cpu.sys,
            user: storageTabs.totals.cpu.user
          }
        },
        memory: {
          label: 'Memory',
          tabs: {
            sum_memory: storageTabs.totals.memory.sum_memory,
            memory_total: storageTabs.totals.memory.aggregated,
            memory_used: storageTabs.totals.memory.used,
            memory_free: storageTabs.totals.memory.free,
            memory_percent: storageTabs.totals.memory.memory
          },
        },
        block_size: storagePages.totals.block_size,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        sum_memory: storageTabs.single.memory.sum_memory,
        memory_used_percent: storageTabs.single.memory.memory,
        cpu: storageTabs.single.cpu.sum_cpu_system_user,
        cpu_system: storageTabs.single.cpu.cpu_system,
        cpu_user: storageTabs.single.cpu.cpu_user,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent
      }
    },
    ost: {
      label: 'OST',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
          },
        },
        block_size: storagePages.totals.block_size
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        data_read: storageTabs.single.data.read,
        data_write: storageTabs.single.data.write,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent
      }
    },
  },
};
