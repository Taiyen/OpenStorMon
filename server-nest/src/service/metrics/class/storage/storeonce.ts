import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageDefaultConfiguration, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { storageDataTemplate } from './common/shared';
import { storageTabs } from './common/tabs';

export const storeonce: ITechnologyHwType<IStorageSubsystem> = {
  label: "HPE StoreOnce",
  heatmap: true,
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
      },
      metrics: {
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        capacity_total: storageMetrics.capacity_total,
        capacity_used: storageMetrics.capacity_used,
        capacity_free: storageMetrics.capacity_free,
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['model', 'version', 'serial', '<vendor>'] },
          },
          healthStatus: true,
          capacity: true,
        },
        simpleGraphs: [
          { metric: 'data_rate', label: 'Data Rate' },
          { metric: 'read', label: 'Data Read' },
          { metric: 'write', label: 'Data Write' },
        ],
      },
      template: storageDataTemplate
    },
    cpu: {
      label: 'CPU',
      totals: {
        cpu: {
          label: 'Total',
          tabs: {
            sys: storageTabs.totals.cpu.sys,
          }
        },
      },
      single: {
        cpu_system: storageTabs.single.cpu.cpu_system,
      }
    },
    pool: {
      label: 'Pool',
      totals: {
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.total,
            aggregated: {
              ...storageTabs.totals.data.aggregated,
              label: 'Aggregated',
            },
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
            dedupe_ratio: storageTabs.totals.data.dedupe_ratio
          },
        },
        replication: {
          label: 'Replication',
          tabs: {
            total: storageTabs.totals.replication.sum_repl,
            read: storageTabs.totals.replication.read_repl,
            write: storageTabs.totals.replication.write_repl,
          },
        },
        job: {
          label: 'Job',
          tabs: {
            data_job_read: storageTabs.totals.job.data_job_read,
            data_job_write: storageTabs.totals.job.data_job_write,
            copy_job_read: storageTabs.totals.job.copy_job_read,
            copy_job_write: storageTabs.totals.job.copy_job_write,
          },
        },
        housekeep: {
          label: 'Housekeeping',
          tabs: {
            // housekeep_status: this.tabs.totals.housekeep.housekeep_status,
            housekeep_pend_data: storageTabs.totals.housekeep.housekeep_pend_data,
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
          },
        },
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_replication: storageTabs.single.replication.read_replication,
        write_replication: storageTabs.single.replication.write_replication,
        data_job_read: storageTabs.single.job.data_job_read,
        data_job_write: storageTabs.single.job.data_job_write,
        copy_job_read: storageTabs.single.job.copy_job_read,
        copy_job_write: storageTabs.single.job.copy_job_write,
        // housekeep_status: this.tabs.single.housekeep.housekeep_status,
        housekeep_pend_data: storageTabs.single.housekeep.housekeep_pend_data,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        // capacity_used: this.tabs.single.capacity.capacity_used,
        dedupe_ratio: storageTabs.single.data.dedupe_ratio
      },
    },
    drive: {
      label: "Drive",
      totals: {
        data: storagePages.totals.data,
      },
      single: {
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
      },
    },
    ethport: {
      label: 'Port (ETH)',
      metrics: {
        read: storageMetrics.read,
        write: storageMetrics.write,
        data_rate: storageMetrics.data_rate,
      },
      totals: {
        data: storagePages.totals.data,
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write
      },
    },
    fcport: {
      label: 'Port (FC)',
      metrics: {
        read: storageMetrics.read,
        write: storageMetrics.write,
        data_rate: storageMetrics.data_rate,
      },
      totals: {
        data: storagePages.totals.data,
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write
      },
    },
    nas: {
      label: 'NAS',
      totals: {
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.total,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
            dedupe_ratio: storageTabs.totals.data.dedupe_ratio,
            stream: storageTabs.totals.data.stream_rate
          },
        },
        replication: {
          label: 'Replication',
          tabs: {
            total: storageTabs.totals.replication.sum_repl,
            read: storageTabs.totals.replication.read_repl,
            write: storageTabs.totals.replication.write_repl,
            stream: storageTabs.totals.replication.stream_repl_rate
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            user_capacity_used: storageTabs.totals.capacity.user_capacity_used,
            disk: storageTabs.totals.capacity.disk_size,
            // ratio: this.tabs.totals.capacity.dedupe_ratio_percent
          },
        },
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        dedupe_ratio: storageTabs.single.data.dedupe_ratio,
        stream: storageTabs.single.data.stream_rate,
        read_replication: storageTabs.single.replication.read_replication,
        write_replication: storageTabs.single.replication.write_replication,
        stream_read_replication: storageTabs.single.replication.stream_read_replication,
        stream_write_replication: storageTabs.single.replication.stream_write_replication,
        user_capacity_used: storageTabs.single.capacity.user_capacity_used,
        disk: storageTabs.single.capacity.disk_size,
        // ratio: this.tabs.single.capacity.dedupe_ratio_percent
      },
    },
    vtl: {
      label: 'Virtual Tape Library',
      totals: {
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.total,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
            dedupe_ratio: storageTabs.totals.data.dedupe_ratio,
            stream: storageTabs.totals.data.stream_rate
          },
        },
        replication: {
          label: 'Replication',
          tabs: {
            total: storageTabs.totals.replication.sum_repl,
            read: storageTabs.totals.replication.read_repl,
            write: storageTabs.totals.replication.write_repl,
            stream: storageTabs.totals.replication.stream_repl_rate
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            user_capacity_used: storageTabs.totals.capacity.user_capacity_used,
            disk: storageTabs.totals.capacity.disk_size,
            // ratio: this.tabs.totals.capacity.dedupe_ratio_percent
          },
        },
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        dedupe_ratio: storageTabs.single.data.dedupe_ratio,
        stream: storageTabs.single.data.stream_rate,
        read_replication: storageTabs.single.replication.read_replication,
        write_replication: storageTabs.single.replication.write_replication,
        stream_read_replication: storageTabs.single.replication.stream_read_replication,
        stream_write_replication: storageTabs.single.replication.stream_write_replication,
        user_capacity_used: storageTabs.single.capacity.user_capacity_used,
        disk: storageTabs.single.capacity.disk_size,
        // ratio: this.tabs.single.capacity.dedupe_ratio_percent
      },
    },
    cat: {
      label: 'Catalyst',
      totals: {
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.total,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
            dedupe_ratio: storageTabs.totals.data.dedupe_ratio,
            stream: storageTabs.totals.data.stream_rate,
            logical: storageTabs.totals.data.logical_data_rate,
            logical_read: storageTabs.totals.data.logical_data_read,
            logical_write: storageTabs.totals.data.logical_data_write
          },
        },
        job: {
          label: 'Job',
          tabs: {
            read_job: storageTabs.totals.job.data_job_read,
            write_job: storageTabs.totals.job.data_job_write,
            read_copy_job: storageTabs.totals.job.copy_job_read,
            write_copy_job: storageTabs.totals.job.copy_job_write,
            stream: storageTabs.totals.job.stream_job_rate,
            logical_read_job: storageTabs.totals.job.logical_data_job_read,
            logical_write_job: storageTabs.totals.job.logical_data_job_write,
            logical_read_copy_job: storageTabs.totals.job.logical_copy_job_read,
            logical_write_copy_job: storageTabs.totals.job.logical_copy_job_write,
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            user_capacity_used: storageTabs.totals.capacity.user_capacity_used,
            disk: storageTabs.totals.capacity.disk_size,
            // ratio: this.tabs.totals.capacity.dedupe_ratio_percent
          },
        },
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        dedupe_ratio: storageTabs.single.data.dedupe_ratio,
        stream: storageTabs.single.data.stream_rate,
        user_capacity_used: storageTabs.single.capacity.user_capacity_used,
        disk: storageTabs.single.capacity.disk_size,
        // ratio: this.tabs.single.capacity.dedupe_ratio_percent,
        logical_read: storageTabs.single.data.logical_data_read,
        logical_write: storageTabs.single.data.logical_data_write
      },
    },
  },
};
