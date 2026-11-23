import { CHART_TYPE, METRIC_AGGREGATE } from '@const/pageResponse.constants';
import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { Color } from '@const/color.constants';
import { IStorageSubsystem } from './common/types';
import { storageConfigurations, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { storageTabs } from './common/tabs';

export const hnas: ITechnologyHwType<IStorageSubsystem> = {
  label: 'HDS HNAS',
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
        node_name: storageConfigurations.node_name,
        model: storageConfigurations.model,
        version: storageConfigurations.version,
        serial: storageConfigurations.serial,
        ip_address: storageConfigurations.ip_address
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
          environment: ['volume', 'pool']
        },
        simpleGraphs: [
          { metric: 'io_rate', label: 'IO Rate' },
          { metric: 'read_io', label: 'IO Read' },
          { metric: 'write_io', label: 'IO Write' },
          { metric: 'data_rate', label: 'Data Rate' },
          { metric: 'read', label: 'Data Read' },
          { metric: 'write', label: 'Data Write' },
        ],
        performanceTable: {
          subsystem: 'node',
          metrics: ['io_rate', 'read_io', 'write_io', 'data_rate', 'read', 'write', 'disk_resp_t', 'disk_resp_t_r', 'disk_resp_t_w']
        }
      },
      template: {
        label: 'HNAS Overview',
        graphs: [
          {
            label: 'IO', partialMetrics: [
              { metric: 'read_io', type: CHART_TYPE.line },
              { metric: 'write_io', type: CHART_TYPE.line }
            ]
          },
          {
            label: 'Data', partialMetrics: [
              { metric: 'read', type: CHART_TYPE.line },
              { metric: 'write', type: CHART_TYPE.line }
            ]
          },
          {
            label: 'Capacity', partialMetrics: [
              { metric: 'capacity_used', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.used },
              { metric: 'capacity_free', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.metric.data.capacity.free }
            ]
          },
          {
            label: 'Pools Data', partialMetrics: [
              { metric: 'data_rate', type: CHART_TYPE.area, stacked: true, aggregate: METRIC_AGGREGATE.items }
            ],
            childSubsystem: 'pool'
          }
        ]
      }
    },
    node: {
      label: 'Node',
      totals: {
        cpu: {
          label: 'CPU',
          tabs: {
            cpu_mfb_load: storageTabs.totals.cpu.cpu_mfb_load,
            cpu_mmb_load: storageTabs.totals.cpu.cpu_mmb_load
          }
        },
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            aggregated: storageTabs.totals.io.aggregated,
            read_io: storageTabs.totals.io.read,
            write_io: storageTabs.totals.io.write,
            forward_io_rate: storageTabs.totals.io.forward_io_rate,
          }
        },
        ops: {
          label: "OPS",
          tabs: {
            nfs_ops_rate: storageTabs.totals.protocol.nfs,
            nfs2_ops_rate: { ...storageTabs.totals.ops.nfs2_ops_rate, label: 'NFSv2' },
            nfs3_ops_rate: { ...storageTabs.totals.ops.nfs3_total, label: 'NFSv3' },
            nfs4_ops_rate: { ...storageTabs.totals.protocol.nfs4, label: 'NFSv4', },
            nfs40_ops_rate: { ...storageTabs.totals.ops.nfs40_ops_rate, label: 'NFSv4.0', },
            nfs41_ops_rate: { ...storageTabs.totals.ops.nfs41_total, label: 'NFSv4.1', },
            smb_ops_rate: { ...storageTabs.totals.protocol.smb_ops_rate, label: 'SMB', },
            smb2_ops_rate: { ...storageTabs.totals.protocol.smb2, label: 'SMBv2', },
            smb20_ops_rate: { ...storageTabs.totals.ops.smb20_ops_rate, label: 'SMBv2.0', },
            smb21_ops_rate: { ...storageTabs.totals.ops.smb21_ops_rate, label: 'SMBv2.1', },
            smb30_ops_rate: { ...storageTabs.totals.ops.smb30_ops_rate, label: 'SMBv3.0', },
          }
        },
        data: storagePages.totals.data,
        latency: {
          label: 'Latency',
          tabs: {
            disk_resp_t: storageTabs.totals.resp_t.disk_resp_t,
            disk_resp_t_r: storageTabs.totals.resp_t.disk_resp_t_r,
            disk_resp_t_w: storageTabs.totals.resp_t.disk_resp_t_w,
            disk_stripe_resp_t_w: storageTabs.totals.resp_t.disk_stripe_resp_t_w,

          }
        },
        memory: {
          label: 'Memory',
          tabs: {
            sum_memory: storageTabs.totals.memory.sum_nvram_memory,
            memory_total: storageTabs.totals.memory.nvram_memory_total,
            memory_used: storageTabs.totals.memory.nvram_memory_used,
            memory_free: storageTabs.totals.memory.nvram_memory_free,
          },
        },
        block_size: storagePages.totals.block_size
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        disk_resp_t: storageTabs.single.resp_t.disk_resp_t,
        disk_resp_t_r: storageTabs.single.resp_t.disk_resp_t_r,
        disk_resp_t_w: storageTabs.single.resp_t.disk_resp_t_w,
        disk_stripe_resp_t_w: storageTabs.totals.resp_t.disk_stripe_resp_t_w,
        forward_io_rate: storageTabs.single.io.forward_io_rate,
        nfs_ops_rate: { ...storageTabs.single.protocol.nfs, label: 'NFS OPS' },
        nfs2_ops_rate: { ...storageTabs.single.ops.nfs2_ops_rate, label: 'NFSv2 OPS' },
        nfs3_ops_rate: { ...storageTabs.single.ops.nfs3_total, label: 'NFSv3 OPS' },
        nfs4_ops_rate: { ...storageTabs.single.protocol.nfs4, label: 'NFSv4 OPS' },
        nfs40_ops_rate: { ...storageTabs.single.ops.nfs40_ops_rate, label: 'NFSv4.0 OPS' },
        nfs41_ops_rate: { ...storageTabs.single.ops.nfs41_total, label: 'NFSv4.1 OPS' },
        smb_ops_rate: { ...storageTabs.single.protocol.smb_ops_rate, label: 'SMB OPS' },
        smb2_ops_rate: { ...storageTabs.single.protocol.smb2, label: 'SMBv2 OPS' },
        smb20_ops_rate: { ...storageTabs.single.ops.smb20_ops_rate, label: 'SMBv2.0 OPS' },
        smb21_ops_rate: { ...storageTabs.single.ops.smb21_ops_rate, label: 'SMBv2.1 OPS' },
        smb30_ops_rate: { ...storageTabs.single.ops.smb30_ops_rate, label: 'SMBv3.0 OPS' },
        cpu_mfb_load: storageTabs.single.cpu.cpu_mfb_load,
        cpu_mmb_load: storageTabs.single.cpu.cpu_mmb_load,
        sum_nvram_memory: storageTabs.single.memory.sum_nvram_memory,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w
      }
    },
    virtual_server: {
      label: 'Virtual Server',
      totals: {
        ops: {
          label: "OPS",
          tabs: {
            ops_rate: storageTabs.totals.ops.total
          }
        },
        data: storagePages.totals.data,
      },
      single: {
        ops_rate: storageTabs.single.ops.ops_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
      },
    },
    pool: {
      label: 'Pool',
      totals: {
        ops: {
          label: "OPS",
          tabs: {
            ops_rate: storageTabs.totals.ops.total
          }
        },
        data: storagePages.totals.data,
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
        ops_rate: storageTabs.single.ops.ops_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
      },
    },
    volume: {
      label: 'Volume',
      totals: {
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
        capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
      },
    },
    drive: {
      label: 'Drive',
      totals: {
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.total
          },
        },
      },
      single: {
        capacity: storageTabs.single.capacity.capacity_total
      },
    },
    fs: {
      label: 'FS',
      totals: {
        ops: {
          label: "OPS",
          tabs: {
            ops_rate: storageTabs.totals.ops.total
          }
        },
        data: storagePages.totals.data,
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: { ...storageTabs.totals.capacity.sum_capacity, label: 'Total' },
            total: { ...storageTabs.totals.capacity.total, label: 'Aggregated' },
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            free: storageTabs.totals.capacity.free,
          },
        },
      },
      single: {
        ops_rate: storageTabs.single.ops.ops_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
      }
    },
    fcport: {
      label: 'Port (FC)',
      totals: {
        data: storagePages.totals.data,
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
      },
    },
    ethport: {
      label: 'Port (ETH)',
      totals: {
        data: storagePages.totals.data,
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
      },
    },
  },
};
