import { CHART_TYPE, METRIC_AGGREGATE } from '@const/pageResponse.constants';
import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageDefaultConfiguration, storageConfigurations, storageDefaultPoolConfiguration, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { defaultNoLatencyTemplate } from './common/shared';
import { storageTabs } from './common/tabs';

export const rubrik: ITechnologyHwType<IStorageSubsystem> = {
  label: 'Rubrik CDM',
  heatmap: false,
  pages: [
    StoragePages.totals,
    StoragePages.healthStatus,
    StoragePages.configuration,
    StoragePages.capacity,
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
        apiVersion: storageConfigurations.apiVersion,
        memory: storageConfigurations.memory,
        disk_capacity: storageConfigurations.disk_capacity,
        flash_capacity: storageConfigurations.flash_capacity,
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
        capacity_free: storageMetrics.capacity_free,
        capacity_used_percent: storageMetrics.capacity_used_percent,
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['model', 'version', 'serial', 'memory', '<vendor>'] },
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
        ],
      },
      template: defaultNoLatencyTemplate
    },
    pool: {
      label: "Pool",
      configuration: {
        ...storageDefaultPoolConfiguration,
      },
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        replication: {
          label: 'Replication',
          tabs: {
            total: storageTabs.totals.replication.total,
            read: storageTabs.totals.replication.replication_in,
            write: storageTabs.totals.replication.replication_out,
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            total: storageTabs.totals.capacity.sum_capacity,
            used: {
              ...storageTabs.totals.capacity.sum_capacity,
              metrics: [
                {
                  ...storageMetrics.system_capacity_used,
                  label: 'System',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                  order: 0,
                },
                {
                  ...storageMetrics.cdp_capacity_used,
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                  order: 1,
                },
                {
                  ...storageMetrics.livemount_capacity_used,
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                  order: 2,
                },
                {
                  ...storageMetrics.snapshot_capacity_used,
                  label: 'Snapshot',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                  order: 3,
                },
                {
                  ...storageMetrics.snapshot_capacity_pending,
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                  order: 4,
                },
              ],
              label: 'Used'
            },
            used_percent: storageTabs.totals.capacity.used_percent,
            // SLA DOMAINS MISSING !
            snap_ingest: {
              label: 'Snapshot Ingest',
              metrics: [
                {
                  ...storageMetrics.snapshot_capacity_physical,
                  aggregate: METRIC_AGGREGATE.sum,
                  type: CHART_TYPE.line,
                  stacked: false,
                  order: 0,
                },
                {
                  ...storageMetrics.snapshot_capacity_ingested,
                  aggregate: METRIC_AGGREGATE.sum,
                  type: CHART_TYPE.line,
                  stacked: false,
                  order: 1,
                },
              ],
            },
            data_reduction: {
              label: 'Data Reduction',
              metrics: [
                {
                  ...storageMetrics.snapshot_capacity_reduction_percent,
                  aggregate: METRIC_AGGREGATE.sum,
                  type: CHART_TYPE.line,
                  stacked: false,
                  order: 0,
                },
              ],
            },
            cloud: {
              label: 'Cloud',
              metrics: [
                {
                  ...storageMetrics.cloud_physical,
                  aggregate: METRIC_AGGREGATE.sum,
                  type: CHART_TYPE.line,
                  stacked: false,
                  order: 0,
                },
                {
                  ...storageMetrics.cloud_ingested,
                  aggregate: METRIC_AGGREGATE.sum,
                  type: CHART_TYPE.line,
                  stacked: false,
                  order: 1,
                },
              ],
            },
          }
        },
        block_size: storagePages.totals.block_size,
        archive: {
          label: 'Archive',
          tabs: {
            archive: {
              label: 'Archive',
              metrics: [
                {
                  ...storageMetrics.archive,
                  type: CHART_TYPE.area,
                  stacked: false,
                  order: 0,
                },
              ],
            },
          },
        },
        ingest: {
          label: 'Ingest',
          tabs: {
            phys_ingest: {
              label: 'Physical Ingest',
              metrics: [
                {
                  ...storageMetrics.physical_ingest,
                  type: CHART_TYPE.area,
                  stacked: false,
                  order: 0,
                },
              ],
            },
          },
        },
      },
      single: {
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        io_rate: storageTabs.single.io.io_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        data_rate: storageTabs.single.data.data_rate,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
      }
    },
    node: {
      label: "Node",
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        cpu: {
          label: 'Cpu',
          tabs: {
            total: storageTabs.totals.cpu.sys,
          },
        },
        network: {
          label: 'Network',
          tabs: {
            network_rate: storageTabs.totals.network.network_rate,
            rx: storageTabs.totals.network.network_rx,
            tx: storageTabs.totals.network.network_tx,
          },
        },
      },
      single: {
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        sys: {
          ...storageTabs.single.cpu.cpu_system,
          label: 'CPU',
        },
        network_rx: storageTabs.single.network.network_rx,
        network_tx: storageTabs.single.network.network_tx,
      },
    }
  }
};
