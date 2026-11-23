import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageDefaultConfiguration, storageConfigurations, storagePages } from './common/configurations';
import { defaultOverview, defaultTemplate } from './common/shared';
import { storageMetrics } from './common/metrics';
import { storageTabs } from './common/tabs';

export const synology: ITechnologyHwType<IStorageSubsystem> = {
  label: 'Synology',
  pages: [
    StoragePages.totals,
    StoragePages.configuration,
    StoragePages.capacity,
    StoragePages.healthStatus
  ],
  subsystems: {
    device: {
      label: "Device",
      pingable: true,
      healthStatus: true,
      totals: {},
      single: {},
      configuration: {
        ...storageDefaultConfiguration,
        machine_name: storageConfigurations.machine_name,
        system_status: storageConfigurations.system_status,
        temperature: storageConfigurations.temperature,
        power_status: storageConfigurations.power_status,
        system_fan_status: storageConfigurations.system_fan_status,
        cpu_fan_status: storageConfigurations.cpu_fan_status
      },
      overview: defaultOverview,
      template: defaultTemplate,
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
        capacity_free: storageMetrics.capacity_free,
      },
    },
    system: {
      label: 'System',
      totals: {
        io: {
          label: 'Totals',
          tabs: {
            cpu: storageTabs.totals.cpu.sum_cpu_system_user,
            cpu_gpu_utilization: storageTabs.totals.cpu.gpu_util_percent,
            memory_overview: storageTabs.totals.memory.overview,
            memory_util_percent: storageTabs.totals.memory.util_percent,
            memory_gpu_aggregated: storageTabs.totals.memory.gpu_aggregated,
            memory_gpu_uitilization: storageTabs.totals.memory.gpu_util_percent,
          }
        },
      },
      single: {
      }
    },
    pool: {
      label: 'Pool',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io
          },
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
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
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent
      }
    },
    volume: {
      label: 'Volume',
      top: {
        'IO': ['read_io', 'write_io', 'io_rate'],
        'Data': ['read', 'write'],
      },
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        block_size: storagePages.totals.block_size,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent
      }
    },
    lun: {
      label: 'LUN',
      totals: {
        io: storagePages.totals.io,
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.total,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write
          }
        },
        latency: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total,
            read: storageTabs.totals.resp_t.read,
            write: storageTabs.totals.resp_t.write,
            port_resp_t: storageTabs.totals.resp_t.port_resp_t,
            disk_resp_t: storageTabs.totals.resp_t.disk_resp_t,
            port_resp_t_r: storageTabs.totals.resp_t.port_resp_t_r,
            disk_resp_t_r: storageTabs.totals.resp_t.disk_resp_t_r,
            port_resp_t_w: storageTabs.totals.resp_t.port_resp_t_w,
            disk_resp_t_w: storageTabs.totals.resp_t.disk_resp_t_w,
          }
        }
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        port_resp_t: storageTabs.single.resp_t.port_resp_t,
        disk_resp_t: storageTabs.single.resp_t.disk_resp_t,
        port_resp_t_r: storageTabs.single.resp_t.port_resp_t_r,
        disk_resp_t_r: storageTabs.single.resp_t.disk_resp_t_r,
        port_resp_t_w: storageTabs.single.resp_t.port_resp_t_w,
        disk_resp_t_w: storageTabs.single.resp_t.disk_resp_t_w,
      }
    },
    drive: {
      label: 'Drive',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            aggregated: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write,
          }
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.total,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write
          }
        }
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
      }
    },
    port: {
      label: 'Port',
      totals: {
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.total,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
          }
        },
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
      }
    },
  },
};
