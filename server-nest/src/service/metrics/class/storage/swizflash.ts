import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageDefaultConfiguration, storageConfigurations, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { defaultTotalsTemplate } from './common/shared';
import { storageTabs } from './common/tabs';

export const swizflash: ITechnologyHwType<IStorageSubsystem> = {
  label: 'IBM FlashSystem 900/840',
  heatmap: true,
  pages: [
    StoragePages.totals,
    StoragePages.heatmap,
    StoragePages.configuration,
    StoragePages.capacity,
    StoragePages.healthStatus,
    //StoragePages.mapping,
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
        product_name: storageConfigurations.product_name,
        performance_statistic_status: storageConfigurations.performance_statistic_status,
        performance_statistic_frequency: storageConfigurations.performance_statistic_frequency,
        last_conf_date: storageConfigurations.last_conf_date,
        capacity_pools: storageConfigurations.capacity_pools,
        volumes_allocated_capacity: storageConfigurations.volumes_allocated_capacity,
        total_overallocation: storageConfigurations.total_overallocation,
        total_mdisk_capacity: storageConfigurations.total_mdisk_capacity,
        total_volumecopy_capacity: storageConfigurations.total_volumecopy_capacity,
        total_free_capacity: storageConfigurations.total_free_capacity,
        total_allocated_extent_capacity: storageConfigurations.total_allocated_extent_capacity,
        total_used_capacity: storageConfigurations.total_used_capacity,
        total_volume_capacity: storageConfigurations.total_volume_capacity,
      },
      metrics: {
        io_rate: storageMetrics.io_rate,
        //read_io: this.metrics.read_io,
        //write_io: this.metrics.write_io,
        data_rate: storageMetrics.data_rate,
        //read: this.metrics.read,
        //write: this.metrics.write,
        resp_t: storageMetrics.resp_t,
        //resp_t_r: this.metrics.resp_t_r,
        //resp_t_w: this.metrics.resp_t_w,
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
          environment: ['pool', 'interface']
        },
        simpleGraphs: [
          { metric: 'io_rate', label: 'IO Rate' },
          //{ metric: 'read_io', label: 'IO Read' },
          //{ metric: 'write_io', label: 'IO Write' },
          { metric: 'data_rate', label: 'Data Rate' },
          //{ metric: 'read', label: 'Data Read' },
          //{ metric: 'write', label: 'Data Write' },
          { metric: 'resp_t', label: 'Latency' },
          //{ metric: 'resp_t_r', label: 'Latency Read' },
          //{ metric: 'resp_t_w', label: 'Latency Write' },
        ],
        performanceTable: {
          subsystem: 'interface',
          metrics: ['io_rate', 'data_rate', 'resp_t', 'resp_t_r', 'resp_t_w']
        }
      },
      template: defaultTotalsTemplate
    },
    system: {
      label: 'System',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io_b,
            aggregated: storageTabs.totals.io.aggregated_b,
            read_io: storageTabs.totals.io.read_b,
            write_io: storageTabs.totals.io.write_b,
          }
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data_b,
            aggregated: storageTabs.totals.data.aggregated_b,
            read: storageTabs.totals.data.read_b,
            write: storageTabs.totals.data.write_b,
          }
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            aggregated: storageTabs.totals.resp_t.total_b,
            read: storageTabs.totals.resp_t.read_b,
            write: storageTabs.totals.resp_t.write_b,
          },
        },
        cpu: {
          label: 'CPU',
          tabs: {
            sys: storageTabs.totals.cpu.sys,
            compress: storageTabs.totals.cpu.compress,
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate_b,
        read_io: storageTabs.single.io.read_io_b,
        write_io: storageTabs.single.io.write_io_b,
        data_rate: storageTabs.single.data.data_rate_b,
        read: storageTabs.single.data.read_b,
        write: storageTabs.single.data.write_b,
        resp_t: storageTabs.single.resp_t.resp_t_b,
        resp_t_r: storageTabs.single.resp_t.resp_t_r_b,
        resp_t_w: storageTabs.single.resp_t.resp_t_w_b,
        cpu_system: storageTabs.single.cpu.cpu_system,
        cpu_compress: storageTabs.single.cpu.cpu_compress,
      },
    },
    /* tier: {
      label: 'Tier',
      totals: {
        capacity: {
          label: 'Capacity',
          tabs: {
            formatted_capacity_total: this.tabs.totals.capacity.formatted_capacity_total,
            raw_capacity_total: this.tabs.totals.capacity.raw_capacity_total,
            compression_saving: this.tabs.totals.capacity.compression_saving,
            dedupe_saving: this.tabs.totals.capacity.dedupe_saving,
          },
        },
      },
      single: {
        formatted_capacity_total: this.tabs.single.capacity.formatted_capacity_total,
        raw_capacity_total: this.tabs.single.capacity.raw_capacity_total,
        compression_saving: this.tabs.single.capacity.compression_saving,
        dedupe_saving: this.tabs.single.capacity.dedupe_saving,
      },
    }, */
    pool: {
      label: 'Pool',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            //total: this.tabs.totals.io.sum_io,
            aggregated: {
              ...storageTabs.totals.io.aggregated,
              label: 'Total',
            },
            //read_io: this.tabs.totals.io.read,
            //write_io: this.tabs.totals.io.write,
            total_b: storageTabs.totals.io.sum_io_b,
            aggregated_b: storageTabs.totals.io.aggregated_b,
            read_io_b: storageTabs.totals.io.read_b,
            write_io_b: storageTabs.totals.io.write_b,
          }
        },
        data: {
          label: 'Data',
          tabs: {
            //total: this.tabs.totals.data.sum_data,
            aggregated: {
              ...storageTabs.totals.data.aggregated,
              label: 'Total',
            },
            //read: this.tabs.totals.data.read,
            //write: this.tabs.totals.data.write,
            total_b: storageTabs.totals.data.sum_data_b,
            aggregated_b: storageTabs.totals.data.aggregated_b,
            read_b: storageTabs.totals.data.read_b,
            write_b: storageTabs.totals.data.write_b,
          }
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            aggregated: {
              ...storageTabs.totals.resp_t.total,
              label: 'Total',
            },
            //read: this.tabs.totals.resp_t.read,
            //write: this.tabs.totals.resp_t.write,
            aggregated_b: storageTabs.totals.resp_t.total_b,
            read_b: storageTabs.totals.resp_t.read_b,
            write_b: storageTabs.totals.resp_t.write_b,
          },
        },
        block_size: {
          label: 'Block Size',
          tabs: {
            total: storageTabs.totals.block_size.total,
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            //capacity: this.tabs.totals.capacity.sum_capacity,
            capacity: storageTabs.totals.capacity.sum_capacity_virtual,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            virtual: storageTabs.totals.capacity.virtual,
            //formatted_capacity_virtual_pool: this.tabs.totals.capacity.formatted_capacity_virtual_pool,
            //raw_capacity_total_pool: this.tabs.totals.capacity.raw_capacity_total_pool,
            //compression_saving: this.tabs.totals.capacity.compression_saving,
            //dedupe_saving: this.tabs.totals.capacity.dedupe_saving,
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        //read_io: this.tabs.single.io.read_io,
        //write_io: this.tabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        //read: this.tabs.single.data.read,
        //write: this.tabs.single.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        //resp_t_r: this.tabs.single.resp_t.resp_t_r,
        //resp_t_w: this.tabs.single.resp_t.resp_t_w,
        block_size: storageTabs.single.block_size.block_size,
        //block_size_r: this.tabs.single.block_size.block_size_r,
        //block_size_w: this.tabs.single.block_size.block_size_w,
        io_rate_b: storageTabs.single.io.io_rate_b,
        read_io_b: storageTabs.single.io.read_io_b,
        write_io_b: storageTabs.single.io.write_io_b,
        data_rate_b: storageTabs.single.data.data_rate_b,
        read_b: storageTabs.single.data.read_b,
        write_b: storageTabs.single.data.write_b,
        resp_t_b: storageTabs.single.resp_t.resp_t_b,
        resp_t_r_b: storageTabs.single.resp_t.resp_t_r_b,
        resp_t_w_b: storageTabs.single.resp_t.resp_t_w_b,
        //// capacity_used: this.tabs.single.capacity.capacity_used,
        sum_capacity_virtual: storageTabs.single.capacity.sum_capacity_virtual,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        virtual_capacity_total: storageTabs.single.capacity.virtual_capacity_total,
        //formatted_capacity_virtual_pool: this.tabs.single.capacity.formatted_capacity_virtual_pool,
        //raw_capacity_total_pool: this.tabs.single.capacity.raw_capacity_total_pool,
        //compression_saving: this.tabs.single.capacity.compression_saving,
        //dedupe_saving: this.tabs.single.capacity.dedupe_saving,
      },
    },
    interface: {
      label: 'Interface',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            aggregated: {
              ...storageTabs.totals.io.aggregated,
              label: 'Total',
            },
          }
        },
        data: {
          label: 'Data',
          tabs: {
            aggregated: {
              ...storageTabs.totals.data.aggregated,
              label: 'Total',
            },
          }
        },
        resp_t: storagePages.totals.resp_t,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        //read_io: this.tabs.single.io.read_io,
        //write_io: this.tabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        //read: this.tabs.single.data.read,
        //write: this.tabs.single.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
      },
    },
    port: {
      label: 'Port',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        others: {
          label: 'Other',
          tabs: {
            crc: storageTabs.totals.other.crc,
            b2b: storageTabs.totals.other.b2b,
          },
        },
        sfp: {
          label: "SFP",
          tabs: {
            sfp_power_rx: {
              ...storageTabs.totals.sfp.sfp_power_rx,
              skipNull: true
            },
            sfp_power_tx: {
              ...storageTabs.totals.sfp.sfp_power_tx,
              skipNull: true
            }
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        crc: storageTabs.single.other.crc,
        b2b: storageTabs.single.other.b2b,
        sfp_power_rx: storageTabs.single.sfp.sfp_power_rx,
        sfp_power_tx: storageTabs.single.sfp.sfp_power_tx,
      },
    },
  },
};
