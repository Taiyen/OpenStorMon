import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageTabs } from './common/tabs';
import { storageConfigurations, storageDefaultConfiguration, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { defaultTemplate } from './common/shared';

export const datadomain: ITechnologyHwType<IStorageSubsystem> = {
  label: 'EMC Datadomain',
  heatmap: true,
  pages: [
    StoragePages.totals,
    StoragePages.heatmap,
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
      single: { phase: storageTabs.single.clean.total },
      customTables: {
        tapeusagehour: {
          label: "VTL Tape every hour",
          properties: [
            { tape: storageConfigurations.tape },
            { location: storageConfigurations.location },
            { status: storageConfigurations.status },
            { pool: storageConfigurations.pool },
            { capacity_total: storageConfigurations.capacity_total },
            { capacity_used: storageConfigurations.capacity_used },
            { capacity_free: storageConfigurations.capacity_free },
            { total_comp_factor: storageConfigurations.total_comp_factor },
            { modification_time: storageConfigurations.modification_time }
          ],
        }
      },
      excluded: {
        global_table: ['tape', 'location', 'status', 'pool', 'capacity_total', 'capacity_used', 'capacity_free', 'total_comp_factor', 'modification_time'],
      },
      configuration: {
        ...storageDefaultConfiguration,
        tape: storageConfigurations.tape,
        pool: storageConfigurations.pool,
        location: storageConfigurations.location,
        status: storageConfigurations.status,
        modification_time: storageConfigurations.modification_time,
        capacity_total: {
          ...storageConfigurations.capacity_total,
          type: "number"
        },
        capacity_used: {
          ...storageConfigurations.capacity_used,
          type: "number"
        },
        capacity_free: {
          ...storageConfigurations.capacity_free,
          type: "number"
        },
        total_comp_factor: storageConfigurations.total_comp_factor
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
        },
        simpleGraphs: [
          { metric: 'io_rate', label: 'IO Rate' },
          { metric: 'read_io', label: 'IO Read' },
          { metric: 'write_io', label: 'IO Write' },
          { metric: 'data_rate', label: 'Data Rate' },
          { metric: 'read', label: 'Data Read' },
          { metric: 'write', label: 'Data Write' },
          { metric: 'resp_t', label: 'Latency' },
          { metric: 'resp_t_r', label: 'Latency Read' },
          { metric: 'resp_t_w', label: 'Latency Write' },
        ]
      },
      template: defaultTemplate
    },
    cpu: {
      label: 'CPU',
      totals: {
        busy: {
          label: 'Total',
          tabs: {
            busy: storageTabs.totals.busy.total,
            //cpu_system: this.tabs.totals.cpu.sys same value as busy
          }
        },
      },
      single: {
        //  cpu_busy: this.tabs.single.cpu.cpu_busy
      },
    },
    tier: {
      label: 'Tier',
      totals: {
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
          },
        },
        compression: {
          label: 'Compression',
          tabs: {
            total_comp_factor: storageTabs.totals.capacity.total_compression_factor,
            data_reduction_percent: storageTabs.totals.capacity.data_reduction_percent,
            pre_compression_capacity_used: storageTabs.totals.capacity.pre_compression_capacity_used
          },
        },
      },
      single: {
        capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        total_comp_factor: storageTabs.single.capacity.total_compression_factor,
        data_reduction_percent: storageTabs.single.capacity.data_reduction_percent,
        pre_compression_capacity_used: storageTabs.single.capacity.pre_compression_capacity_used
      }
    },
    pool: {
      label: 'Pool',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
          },
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
          }
        },
        resp_t: storagePages.totals.resp_t,
        replication: {
          label: 'Replication',
          tabs: {
            total: storageTabs.totals.replication.sum_repl,
          }
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
          },
        },
        block_size: {
          label: 'Block size',
          tabs: {
            total: storageTabs.totals.block_size.total
          },
        }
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
        repl_rate: storageTabs.single.replication.total,
        read_replication: storageTabs.single.replication.read_replication,
        write_replication: storageTabs.single.replication.write_replication,
        capacity: storageTabs.single.capacity.sum_capacity,
        // capacity_used: this.tabs.single.capacity.capacity_used,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
      }
    },
    vtl_pool: {
      label: 'VTL Pool',
      totals: {
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            total: {
              ...storageTabs.totals.capacity.total,
              label: 'Aggregated',
            },
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            free: storageTabs.totals.capacity.free,
          },
        },
        compression: {
          label: 'Compression',
          tabs: {
            compression: storageTabs.totals.capacity.total_compression_factor,
          },
        },
      },
      single: {
        capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        compression: storageTabs.single.capacity.total_compression_factor
      }
    },
    drive: {
      label: 'Drive',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        busy: {
          label: 'Busy',
          tabs: {
            total: storageTabs.totals.busy.sum_busy,
            aggregated: {
              ...storageTabs.totals.busy.total,
              label: 'Aggregated',
            },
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
        cpu_busy: storageTabs.single.cpu.cpu_busy,
      },
    },
    fcport: {
      label: 'Port (FC)',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        block_size: storagePages.totals.block_size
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
        block_size_w: storageTabs.single.block_size.block_size_w
      }
    },
    ethport: {
      label: 'Port (ETH)',
      totals: {
        data: storagePages.totals.data
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
      }
    },
    sasport: {
      label: 'Port (SAS)',
      totals: {
        data: storagePages.totals.data
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
      }
    },
    fs: {
      label: 'Filesystem',
      totals: {
        ops: {
          label: 'OPS',
          tabs: {
            aggregated: storageTabs.totals.ops.aggregated,
          },
        },
        data: storagePages.totals.data,
      },
      single: {
        ops_rate: storageTabs.single.ops.ops_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        //read_ops: this.tabs.single.ops.read_ops,
        //write_ops: this.tabs.single.ops.write_ops,
        //phase: this.tabs.single.clean.total
      }
    },
    ddboost: {
      label: 'Ddboost',
      totals: {
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data
          },
        },
        net: {
          label: 'Net',
          tabs: {
            total: storageTabs.totals.net.sum_net
          },
        },
        bound: {
          label: 'Bound',
          tabs: {
            pre_comp: storageTabs.totals.bound.sum_bound_pre_comp,
            network: storageTabs.totals.bound.sum_bound_net,
          },
        },
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        net: storageTabs.single.net.total,
        net_read: storageTabs.single.net.read,
        net_write: storageTabs.single.net.write,
        outbound_pre_comp: storageTabs.single.bound.outbound_pre_comp,
        inbound_pre_comp: storageTabs.single.bound.inbound_pre_comp,
        outbound_net: storageTabs.single.bound.outbound_net,
        inbound_net: storageTabs.single.bound.inbound_net,

      }
    },
    mtree: {
      label: 'Mtree',
      totals: {
        data: storagePages.totals.data,
        capacity: {
          label: 'Capacity',
          tabs: {
            total: {
              ...storageTabs.totals.capacity.total,
              label: 'Capacity'
            },
            compression: storageTabs.totals.capacity.total_compression_factor
            //used: this.tabs.totals.capacity.used,
          },
        },
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        capacity: {
          ...storageTabs.single.capacity.capacity_total,
          label: 'Capacity'
        },
        compression: storageTabs.single.capacity.sum_compression_factor
      },
    }
  },
};
