import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageConfigurations, storageDefaultConfiguration, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { ioDataCapacityTemplate } from './common/shared';
import { storageTabs } from './common/tabs';

export const oceanstornas: ITechnologyHwType<IStorageSubsystem> = {
  label: 'Huawei OceanStorNAS',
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
        id: storageConfigurations.id,
        node_name: storageConfigurations.node_name,
        ...storageDefaultConfiguration,
        health_status: storageConfigurations.health_status,
        running_status: storageConfigurations.running_status,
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
            'System': { keys: ['model', 'version', 'serial', '<vendor>'] },
            'Network': { keys: ['ip_address'] }
          },
          healthStatus: true,
          capacity: true,
          environment: ['pool']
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
      template: ioDataCapacityTemplate
    },
    cluster: {
      label: 'Cluster',
      totals: {
        cpu: {
          label: 'CPU',
          tabs: {
            total: storageTabs.totals.cpu.sys,
          },
        },
        io: storagePages.totals.io,
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: storageTabs.totals.data.aggregated,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
            fs_total: storageTabs.totals.protocol.fs_data_rate,
            fs_read: storageTabs.totals.protocol.fs_read,
            fs_write: storageTabs.totals.protocol.fs_write
          }
        },
        cache: {
          label: 'Cache',
          tabs: {
            cache_usage_percent: storageTabs.totals.cache.cache_usage,
          },
        },
        block_size: storagePages.totals.block_size,
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        fs_data: storageTabs.single.data.fs_total,
        fs_read: storageTabs.single.data.fs_read,
        fs_write: storageTabs.single.data.fs_write,
        nfs_resp_t: storageTabs.single.protocol.nfs_resp_t,
        nfs_resp_t_r: storageTabs.single.protocol.nfs_resp_t_r,
        nfs_resp_t_w: storageTabs.single.protocol.nfs_resp_t_w,
        cifs_resp_t: storageTabs.single.protocol.cifs_resp_t,
        cifs_resp_t_r: storageTabs.single.protocol.cifs_resp_t_r,
        cifs_resp_t_w: storageTabs.single.protocol.cifs_resp_t_w,
        cache_usage_percent: storageTabs.single.cache.cache_usage_percent,
        cpu_system: storageTabs.single.cpu.cpu_system,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
      },
    },
    pool: {
      label: 'Pool',
      totals: {
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            free: storageTabs.totals.capacity.free
          },
        },
      },
      single: {
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent
      },
    },
    node: {
      label: 'Node',
      totals: {
        cpu: {
          label: 'CPU',
          tabs: {
            total: storageTabs.totals.cpu.sys,
          },
        },
        io: storagePages.totals.io,
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: storageTabs.totals.data.aggregated,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
            fs_total: storageTabs.totals.protocol.fs_data_rate,
            fs_read: storageTabs.totals.protocol.fs_read,
            fs_write: storageTabs.totals.protocol.fs_write
          }
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            nfs_resp_t: storageTabs.totals.protocol.nfs_resp_t,
            nfs_resp_t_r: storageTabs.totals.protocol.nfs_resp_t_r,
            nfs_resp_t_w: storageTabs.totals.protocol.nfs_resp_t_w,
            cifs_resp_t: storageTabs.totals.protocol.cifs_resp_t,
            cifs_resp_t_r: storageTabs.totals.protocol.cifs_resp_t_r,
            cifs_resp_t_w: storageTabs.totals.protocol.cifs_resp_t_w,
          }
        },
        cache: {
          label: 'Cache',
          tabs: {
            cache_usage_percent: storageTabs.totals.cache.cache_usage,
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
        fs_data: storageTabs.single.data.fs_total,
        fs_read: storageTabs.single.data.fs_read,
        fs_write: storageTabs.single.data.fs_write,
        nfs_resp_t: storageTabs.single.protocol.nfs_resp_t,
        nfs_resp_t_r: storageTabs.single.protocol.nfs_resp_t_r,
        nfs_resp_t_w: storageTabs.single.protocol.nfs_resp_t_w,
        cifs_resp_t: storageTabs.single.protocol.cifs_resp_t,
        cifs_resp_t_r: storageTabs.single.protocol.cifs_resp_t_r,
        cifs_resp_t_w: storageTabs.single.protocol.cifs_resp_t_w,
        cache_usage_percent: storageTabs.single.cache.cache_usage_percent,
        cpu_system: storageTabs.single.cpu.cpu_system,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
      },
    },
    drive: {
      label: 'Drive',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp: storagePages.totals.resp_t,
        block_size: storagePages.totals.block_size,
        queue: {
          label: 'Queue',
          tabs: {
            queue: storageTabs.totals.queue.queue_length
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: {
              ...storageTabs.totals.capacity.sum_capacity,
              label: 'Total',
            },
            total: {
              ...storageTabs.totals.capacity.total,
              label: 'Aggregated',
            },
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            free: storageTabs.totals.capacity.free,
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        queue: storageTabs.single.queue.queue_length,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
      },
    },
    ethport: {
      label: 'Port (Ethernet)',
      totals: {
        data: storagePages.totals.data
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write
      },
    },
  },
};
