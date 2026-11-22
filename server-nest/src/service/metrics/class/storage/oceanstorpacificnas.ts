import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageDefaultConfiguration, storageConfigurations, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { ioDataCapacityTemplate } from './common/shared';
import { storageTabs } from './common/tabs';

export const oceanstorpacificnas: ITechnologyHwType<IStorageSubsystem> = {
  label: 'Huawei OceanstorPacificNAS',
  heatmap: false,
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
        ...storageDefaultConfiguration,
        node_name: storageConfigurations.node_name
      },
      metrics: {
        io_rate: storageMetrics.io_rate,
        read_io: storageMetrics.read_io,
        write_io: storageMetrics.write_io,
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        resp_t: storageMetrics.resp_t,
        resp_t_r: storageMetrics.resp_t_r,
        resp_t_w: storageMetrics.resp_t_w,
        capacity_total: storageMetrics.capacity_total,
        capacity_used: storageMetrics.capacity_used,
        capacity_used_percent: storageMetrics.capacity_used_percent,
        capacity_free: storageMetrics.capacity_free,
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
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            aggregated: storageTabs.totals.io.aggregated,
            io_total_type: storageTabs.totals.io.sum_total_io_type,
            read_io: storageTabs.totals.io.read,
            io_read_type: storageTabs.totals.io.sum_read_io_type,
            write_io: storageTabs.totals.io.write,
            io_write_type: storageTabs.totals.io.sum_write_io_type,
            hdfs_io_rate: storageTabs.totals.io.hdfs_io_rate,
            hdfs_read_io: storageTabs.totals.io.hdfs_read_io,
            hdfs_write_io: storageTabs.totals.io.hdfs_write_io,
            ops_rate: {
              ...storageTabs.totals.ops.total,
              label: 'OPS total'
            },
            ops_read: {
              ...storageTabs.totals.ops.read,
              label: 'OPS read'
            },
            ops_write: {
              ...storageTabs.totals.ops.write,
              label: 'OPS write'
            },
          }
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: storageTabs.totals.data.aggregated,
            data_total_type: storageTabs.totals.data.sum_total_data_type,
            read: storageTabs.totals.data.read,
            data_read_type: storageTabs.totals.data.sum_read_data_type,
            write: storageTabs.totals.data.write,
            data_write_type: storageTabs.totals.data.sum_write_data_type,
            hdfs_data_rate: storageTabs.totals.data.hdfs_data_rate,
            hdfs_read: storageTabs.totals.data.hdfs_read,
            hdfs_write: storageTabs.totals.data.hdfs_write,
            file_data_rate: storageTabs.totals.data.file_data_rate,
            file_read: storageTabs.totals.data.file_read,
            file_write: storageTabs.totals.data.file_write,
            object_data_rate: storageTabs.totals.data.object_data_rate,
            object_read: storageTabs.totals.data.object_read,
            object_write: storageTabs.totals.data.object_write,
          }
        },
        resp: {
          label: 'Latency',
          tabs: {
            nfs_resp_t: storageTabs.totals.protocol.nfs_resp_t,
            nfs_resp_t_r: storageTabs.totals.protocol.nfs_resp_t_r,
            nfs_resp_t_w: storageTabs.totals.protocol.nfs_resp_t_w
          }
        },
        cpu: {
          label: 'CPU',
          tabs: {
            total: storageTabs.totals.cpu.sys,
          },
        },
        cache: {
          label: 'Cache',
          tabs: {
            cache_usage_percent: storageTabs.totals.cache.cache_usage,
          },
        },
        block_size: storagePages.totals.block_size
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        io_total_type: storageTabs.single.io.sum_total_io_type,
        hdfs_io_rate: {
          ...storageTabs.single.io.hdfs_io_rate,
          label: "HDFS IO Total"
        },
        ops_rate: {
          ...storageTabs.single.ops.ops_rate,
          label: 'OPS total'
        },
        data_rate: storageTabs.single.data.data_rate,
        data_total_type: storageTabs.single.data.sum_total_data_type,
        hdfs_data_rate: {
          ...storageTabs.single.data.hdfs_data_rate,
          label: "HDFS Data"
        },
        file_data_rate: storageTabs.single.data.file_data_rate,
        object_data_rate: {
          ...storageTabs.single.data.object_data_rate,
          label: "Object Data"
        },
        read: storageTabs.single.data.read,
        data_read_type: storageTabs.single.data.sum_read_data_type,
        hdfs_read: storageTabs.single.data.hdfs_read,
        file_read: storageTabs.single.data.file_read,
        object_read: storageTabs.single.data.object_read,
        write: storageTabs.single.data.write,
        data_write_type: storageTabs.single.data.sum_write_data_type,
        hdfs_write: storageTabs.single.data.hdfs_write,
        file_write: storageTabs.single.data.file_write,
        object_write: storageTabs.single.data.object_write,
        read_io: storageTabs.single.io.read_io,
        io_read_type: storageTabs.single.io.sum_read_io_type,
        hdfs_read_io: {
          ...storageTabs.single.io.hdfs_read_io,
          label: "HDFS Read IO"
        },
        ops_read: storageTabs.single.ops.read_ops,
        write_io: storageTabs.single.io.write_io,
        io_write_type: storageTabs.single.io.sum_write_io_type,
        hdfs_write_io: {
          ...storageTabs.single.io.hdfs_write_io,
          label: "HDFS Write IO"
        },
        ops_write: storageTabs.single.ops.write_ops,
        nfs_resp_t: storageTabs.single.protocol.nfs_resp_t,
        nfs_resp_t_r: storageTabs.single.protocol.nfs_resp_t_r,
        nfs_resp_t_w: storageTabs.single.protocol.nfs_resp_t_w,
        cache_usage_percent: storageTabs.single.cache.cache_usage_percent,
        cpu_system: storageTabs.single.cpu.cpu_system,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w
      },
    },
    node: {
      label: 'Node',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            aggregated: storageTabs.totals.io.aggregated,
            io_total_object_type: storageTabs.totals.io.sum_total_io_object_type,
            read_io: storageTabs.totals.io.read,
            io_read_object_type: storageTabs.totals.io.sum_read_io_object_type,
            write_io: storageTabs.totals.io.write,
            io_write_object_type: storageTabs.totals.io.sum_write_io_object_type,
            hdfs_io_rate: storageTabs.totals.io.hdfs_io_rate,
            hdfs_read_io: storageTabs.totals.io.hdfs_read_io,
            hdfs_write_io: storageTabs.totals.io.hdfs_write_io,
            ops_rate: {
              ...storageTabs.totals.ops.total,
              label: 'OPS total'
            },
            ops_read: {
              ...storageTabs.totals.ops.read,
              label: 'OPS read'
            },
            ops_write: {
              ...storageTabs.totals.ops.write,
              label: 'OPS write'
            },
            object_io_rate: storageTabs.totals.io.object_io_rate,
            object_read_io: storageTabs.totals.io.object_read_io,
            object_write_io: storageTabs.totals.io.object_write_io,
          }
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: storageTabs.totals.data.aggregated,
            data_total_type: storageTabs.totals.data.sum_total_data_type,
            read: storageTabs.totals.data.read,
            data_read_type: storageTabs.totals.data.sum_read_data_type,
            write: storageTabs.totals.data.write,
            data_write_type: storageTabs.totals.data.sum_write_data_type,
            hdfs_data_rate: storageTabs.totals.data.hdfs_data_rate,
            hdfs_read: storageTabs.totals.data.hdfs_read,
            hdfs_write: storageTabs.totals.data.hdfs_write,
            file_data_rate: storageTabs.totals.data.file_data_rate,
            file_read: storageTabs.totals.data.file_read,
            file_write: storageTabs.totals.data.file_write,
            object_data_rate: storageTabs.totals.data.object_data_rate,
            object_read: storageTabs.totals.data.object_read,
            object_write: storageTabs.totals.data.object_write,
          }
        },
        resp: {
          label: 'Latency',
          tabs: {
            nfs_resp_t: storageTabs.totals.protocol.nfs_resp_t,
            nfs_resp_t_r: storageTabs.totals.protocol.nfs_resp_t_r,
            nfs_resp_t_w: storageTabs.totals.protocol.nfs_resp_t_w
          }
        },
        cpu: {
          label: 'CPU',
          tabs: {
            total: storageTabs.totals.cpu.sys,
          },
        },
        cache: {
          label: 'Cache',
          tabs: {
            cache_usage_percent: storageTabs.totals.cache.cache_usage,
          },
        },
        block_size: storagePages.totals.block_size
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        io_total_object_type: storageTabs.single.io.sum_total_io_object_type,
        hdfs_io_rate: {
          ...storageTabs.single.io.hdfs_io_rate,
          label: "HDFS IO Total"
        },
        ops_rate: {
          ...storageTabs.single.ops.ops_rate,
          label: 'OPS total'
        },
        object_io_rate: {
          ...storageTabs.single.io.object_io_rate,
          label: "Object IO Total"
        },
        data_rate: storageTabs.single.data.data_rate,
        data_total_type: storageTabs.single.data.sum_total_data_type,
        hdfs_data_rate: {
          ...storageTabs.single.data.hdfs_data_rate,
          label: "HDFS Data"
        },
        file_data_rate: storageTabs.single.data.file_data_rate,
        object_data_rate: {
          ...storageTabs.single.data.object_data_rate,
          label: "Object Data"
        },
        read: storageTabs.single.data.read,
        data_read_type: storageTabs.single.data.sum_read_data_type,
        hdfs_read: storageTabs.single.data.hdfs_read,
        file_read: storageTabs.single.data.file_read,
        object_read: storageTabs.single.data.object_read,
        write: storageTabs.single.data.write,
        data_write_type: storageTabs.single.data.sum_write_data_type,
        hdfs_write: storageTabs.single.data.hdfs_write,
        file_write: storageTabs.single.data.file_write,
        object_write: storageTabs.single.data.object_write,
        read_io: storageTabs.single.io.read_io,
        io_read_object_type: storageTabs.single.io.sum_read_io_object_type,
        hdfs_read_io: {
          ...storageTabs.single.io.hdfs_read_io,
          label: "HDFS Read IO"
        },
        ops_read: storageTabs.single.ops.read_ops,
        object_read_io: {
          ...storageTabs.single.io.object_read_io,
          label: "Object Read IO"
        },
        write_io: storageTabs.single.io.write_io,
        io_write_object_type: storageTabs.single.io.sum_write_io_object_type,
        hdfs_write_io: {
          ...storageTabs.single.io.hdfs_write_io,
          label: "HDFS Write IO"
        },
        ops_write: storageTabs.single.ops.write_ops,
        object_write_io: {
          ...storageTabs.single.io.object_write_io,
          label: "Object Write IO"
        },
        nfs_resp_t: storageTabs.single.protocol.nfs_resp_t,
        nfs_resp_t_r: storageTabs.single.protocol.nfs_resp_t_r,
        nfs_resp_t_w: storageTabs.single.protocol.nfs_resp_t_w,
        cache_usage_percent: storageTabs.single.cache.cache_usage_percent,
        cpu_system: storageTabs.single.cpu.cpu_system,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w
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
            free: storageTabs.totals.capacity.free,
          },
        },
        compression: {
          label: 'Compression',
          tabs: {
            deduplication: storageTabs.totals.capacity.dedupe_saving,
            total: storageTabs.totals.capacity.sum_compression_capacity,
            compression: storageTabs.totals.capacity.compression_saving,
            data_reduction: storageTabs.totals.capacity.data_reduction_ratio,
          }
        },
      },
      single: {
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        deduplication: storageTabs.single.capacity.dedupe_saving,
        sum_compression: storageTabs.single.capacity.sum_compression_capacity,
        compression: storageTabs.single.capacity.compression_saving,
        data_reduction_ratio: storageTabs.single.capacity.data_reduction_ratio,
      },
    },
    drive: {
      label: 'Drive',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp: storagePages.totals.resp_t,
        block_size: storagePages.totals.block_size,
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
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
      },
    },
    ethport: {
      label: 'Port (Ethernet)',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        block_size: storagePages.totals.block_size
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
      },
    },
  },
};
