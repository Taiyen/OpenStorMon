import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageConfigurations, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { defaultOverview, defaultTemplate } from './common/shared';
import { storageTabs } from './common/tabs';

export const vplex: ITechnologyHwType<IStorageSubsystem> = {
  label: 'EMC VPLEX',
  heatmap: true,
  pages: [
    StoragePages.totals,
    StoragePages.heatmap,
    StoragePages.configuration,
    StoragePages.capacity,
    StoragePages.healthStatus,
    StoragePages.mapping
  ],
  subsystems: {
    device: {
      label: "Device",
      pingable: true,
      healthStatus: true,
      totals: {},
      single: {},
      configuration: {
        cluster_name: storageConfigurations.cluster_name,
        version: storageConfigurations.version,
        serial: storageConfigurations.serial,
        ip_address: storageConfigurations.ip_address,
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
        ...defaultOverview,
        sections: {
          ...defaultOverview.sections,
          configuration: {
            ...defaultOverview.sections.configuration,
            'System': {
              keys: ['cluster_name', ...defaultOverview.sections.configuration['System'].keys]
            }
          }
        }
      },
      template: defaultTemplate
    },
    director: {
      label: 'Director',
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
            total: storageTabs.totals.resp_t.total,
            read: storageTabs.totals.resp_t.read,
            write: storageTabs.totals.resp_t.write
          }
        },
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
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        cpu_busy: storageTabs.single.cpu.cpu_busy,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
      },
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
        capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
      }
    },
    volume: {
      label: 'Volume',
      parent: 'pool',
      top: {
        'IO': ['io_rate'],
        'Data': ['read', 'write', 'data_rate'],
        'Latency': ['resp_t', 'resp_t_r', 'resp_t_w'],
      },
      totals: {
        io: {
          label: 'IO',
          tabs: {
            aggregated: storageTabs.totals.io.aggregated
          },
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: storageTabs.totals.data.aggregated,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
          },
        },
        resp_t: storagePages.totals.resp_t,
        capacity: {
          label: 'Capacity',
          tabs: {
            total: storageTabs.totals.capacity.total,
          },
        },
        block_size: {
          label: 'Block Size',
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
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        block_size: storageTabs.single.block_size.block_size,
        capacity_total: storageTabs.single.capacity.capacity_total,
      }
    },
    feport: {
      label: 'FE Port',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            aggregated: storageTabs.totals.io.aggregated
          },
        },
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        block_size: {
          label: 'Block Size',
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
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        block_size: storageTabs.single.block_size.block_size,
      }
    },
    beport: {
      label: 'BE Port',
      totals: {
        data: storagePages.totals.data,
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
      },
    },
    host: {
      label: 'Host',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            aggregated: storageTabs.totals.io.aggregated
          },
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: storageTabs.totals.data.aggregated,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
          },
        },
        resp_t: storagePages.totals.resp_t,
        block_size: {
          label: 'Block Size',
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
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        block_size: storageTabs.single.block_size.block_size,
      }
    },
  },
};
