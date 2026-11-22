import { CHART_TYPE, METRIC_AGGREGATE } from '@const/pageResponse.constants';
import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { Color } from '@const/color.constants';
import { metricTypes } from '../../Definitions';
import { IStorageSubsystem } from './common/types';
import { storageDefaultConfiguration, storagePages, storageConfigurations } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { defaultOverview, defaultTemplate, defaultStorageTops } from './common/shared';
import { storageTabs } from './common/tabs';

export const netapp: ITechnologyHwType<IStorageSubsystem> = {
  label: 'NetApp',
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
      single: {},
      configuration: {
        ...storageDefaultConfiguration,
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
      overview: defaultOverview,
      template: defaultTemplate,
    },
    cluster: {
      label: "Cluster",
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
          },
        },
      },
      single: {},
    },
    node: {
      label: "Node",
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        cpu: {
          label: 'CPU',
          tabs: {
            total: storageTabs.totals.busy.total
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        data_read: storageTabs.single.data.read,
        data_write: storageTabs.single.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        cpu: {
          ...storageTabs.single.cpu.cpu_busy,
          label: "CPU Load",
        },
      }
    },
    pool: {
      label: "Pool",
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        block_size: storagePages.totals.block_size,
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        data_read: storageTabs.single.data.read,
        data_write: storageTabs.single.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
      },
    },
    svm: {
      label: 'SVM',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            sum: {
              label: 'Total',
              metrics: [
                {
                  ...metricTypes.iops,
                  metric: 'iscsi_io_rate',
                  label: 'iSCSI IO',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                },
                {
                  ...metricTypes.iops,
                  metric: 'fcp_io_rate',
                  label: 'FCP IO',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                },
                {
                  ...metricTypes.iops,
                  metric: 'cifs_io_rate',
                  label: 'CIFS IO',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                },
                {
                  ...metricTypes.iops,
                  metric: 'nfs3_io_rate',
                  label: 'NFS3 IO',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                },
                {
                  ...metricTypes.iops,
                  metric: 'nfs4_io_rate',
                  label: 'NFS4 IO',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                },
                {
                  ...metricTypes.iops,
                  metric: 'nfs41_io_rate',
                  label: 'NFS41 IO',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                },
              ],
              skipNull: true
            },
            iscsi_read: {
              label: 'iSCSI Read',
              metrics: [
                {
                  ...metricTypes.iops,
                  metric: 'iscsi_read_io',
                  label: 'iSCSI IO Read',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                },
              ],
              skipNull: true
            },
            iscsi_write: {
              label: 'iSCSI Write',
              metrics: [
                {
                  ...metricTypes.iops,
                  metric: 'iscsi_write_io',
                  label: 'iSCSI IO Write',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                },
              ],
              skipNull: true
            },
            fcp_read: {
              label: 'FCP Read',
              metrics: [
                {
                  ...metricTypes.iops,
                  metric: 'fcp_read_io',
                  label: 'FCP IO Read',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                },
              ],
              skipNull: true
            },
            fcp_write: {
              label: 'FCP Write',
              metrics: [
                {
                  ...metricTypes.iops,
                  metric: 'fcp_write_io',
                  label: 'FCP IO Write',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                },
              ],
              skipNull: true
            },
            cifs_read: {
              label: 'CIFS Read',
              metrics: [
                {
                  ...metricTypes.iops,
                  metric: 'cifs_read_io',
                  label: 'CIFS IO Read',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                },
              ],
              skipNull: true
            },
            cifs_write: {
              label: 'CIFS Write',
              metrics: [
                {
                  ...metricTypes.iops,
                  metric: 'cifs_write_io',
                  label: 'CIFS IO Write',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                },
              ],
              skipNull: true
            },
            nfs3_read: {
              label: 'NFS3 Read',
              metrics: [
                {
                  ...metricTypes.iops,
                  metric: 'nfs3_read_io',
                  label: 'NFS3 IO Read',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                },
              ],
              skipNull: true
            },
            nfs3_write: {
              label: 'NFS3 Write',
              metrics: [
                {
                  ...metricTypes.iops,
                  metric: 'nfs3_write_io',
                  label: 'NFS3 IO Write',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                },
              ],
              skipNull: true
            },
            nfs4_read: {
              label: 'NFS4 Read',
              metrics: [
                {
                  ...metricTypes.iops,
                  metric: 'nfs4_read_io',
                  label: 'NFS4 IO Read',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                },
              ],
              skipNull: true
            },
            nfs4_write: {
              label: 'NFS4 Write',
              metrics: [
                {
                  ...metricTypes.iops,
                  metric: 'nfs4_write_io',
                  label: 'NFS4 IO Write',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                },
              ],
              skipNull: true
            },
            nfs41_read: {
              label: 'NFS41 Read',
              metrics: [
                {
                  ...metricTypes.iops,
                  metric: 'nfs41_read_io',
                  label: 'NFS41 IO Read',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                },
              ],
              skipNull: true
            },
            nfs41_write: {
              label: 'NFS41 Write',
              metrics: [
                {
                  ...metricTypes.iops,
                  metric: 'nfs41_write_io',
                  label: 'NFS41 IO Write',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                },
              ],
              skipNull: true
            },
          },
        },
        data: {
          label: 'Data',
          tabs: {
            sum: {
              label: 'Total',
              metrics: [
                {
                  ...metricTypes.throughput,
                  metric: 'iscsi_data_rate',
                  label: 'iSCSI Data',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                },
                {
                  ...metricTypes.throughput,
                  metric: 'fcp_data_rate',
                  label: 'FCP Data',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                },
                {
                  ...metricTypes.throughput,
                  metric: 'cifs_data_rate',
                  label: 'CIFS Data',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                },
                {
                  ...metricTypes.throughput,
                  metric: 'nfs3_data_rate',
                  label: 'NFS3 Data',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                },
                {
                  ...metricTypes.throughput,
                  metric: 'nfs4_data_rate',
                  label: 'NFS4 Data',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                },
                {
                  ...metricTypes.throughput,
                  metric: 'nfs41_data_rate',
                  label: 'NFS41 Data',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: true,
                },
              ],
              skipNull: true
            },
            iscsi_read: {
              label: 'iSCSI Read',
              metrics: [
                {
                  ...metricTypes.throughput,
                  metric: 'iscsi_read',
                  label: 'iSCSI Data Read',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                },
              ],
              skipNull: true
            },
            iscsi_write: {
              label: 'iSCSI Write',
              metrics: [
                {
                  ...metricTypes.throughput,
                  metric: 'iscsi_write',
                  label: 'iSCSI Data Write',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                },
              ],
              skipNull: true
            },
            fcp_read: {
              label: 'FCP Read',
              metrics: [
                {
                  ...metricTypes.throughput,
                  metric: 'fcp_read',
                  label: 'FCP Data Read',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                },
              ],
              skipNull: true
            },
            fcp_write: {
              label: 'FCP Write',
              metrics: [
                {
                  ...metricTypes.throughput,
                  metric: 'fcp_write',
                  label: 'FCP Data Write',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                },
              ],
              skipNull: true
            },
            cifs_read: {
              label: 'CIFS Read',
              metrics: [
                {
                  ...metricTypes.throughput,
                  metric: 'cifs_read',
                  label: 'CIFS Data Read',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                },
              ],
              skipNull: true
            },
            cifs_write: {
              label: 'CIFS Write',
              metrics: [
                {
                  ...metricTypes.throughput,
                  metric: 'cifs_write',
                  label: 'CIFS IO Write',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                },
              ],
              skipNull: true
            },
            nfs3_read: {
              label: 'NFS3 Read',
              metrics: [
                {
                  ...metricTypes.throughput,
                  metric: 'nfs3_read',
                  label: 'NFS3 Data Read',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                },
              ],
              skipNull: true
            },
            nfs3_write: {
              label: 'NFS3 Write',
              metrics: [
                {
                  ...metricTypes.throughput,
                  metric: 'nfs3_write',
                  label: 'NFS3 Data Write',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                },
              ],
              skipNull: true
            },
            nfs4_read: {
              label: 'NFS4 Read',
              metrics: [
                {
                  ...metricTypes.throughput,
                  metric: 'nfs4_read',
                  label: 'NFS4 Data Read',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                },
              ],
              skipNull: true
            },
            nfs4_write: {
              label: 'NFS4 Write',
              metrics: [
                {
                  ...metricTypes.throughput,
                  metric: 'nfs4_write',
                  label: 'NFS4 Data Write',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                },
              ],
              skipNull: true
            },
            nfs41_read: {
              label: 'NFS41 Read',
              metrics: [
                {
                  ...metricTypes.throughput,
                  metric: 'nfs41_read',
                  label: 'NFS41 Data Read',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                },
              ],
              skipNull: true
            },
            nfs41_write: {
              label: 'NFS41 Write',
              metrics: [
                {
                  ...metricTypes.throughput,
                  metric: 'nfs41_write',
                  label: 'NFS41 Data Write',
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: true,
                },
              ],
              skipNull: true
            },
          },
        },
        latency: {
          label: 'Latency',
          tabs: {
            iscsi_read: {
              label: 'iSCSI Read',
              metrics: [
                {
                  ...metricTypes.latency,
                  metric: 'iscsi_resp_t_r',
                  label: 'iSCSI Read Latency',
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: false,
                },
              ],
              skipNull: true
            },
            iscsi_write: {
              label: 'iSCSI Write',
              metrics: [
                {
                  ...metricTypes.latency,
                  metric: 'iscsi_resp_t_w',
                  label: 'iSCSI Write Latency',
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: false,
                },
              ],
              skipNull: true
            },
            fcp_read: {
              label: 'FCP Read',
              metrics: [
                {
                  ...metricTypes.latency,
                  metric: 'fcp_resp_t_r',
                  label: 'FCP Read Latency',
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: false,
                },
              ],
              skipNull: true
            },
            fcp_write: {
              label: 'FCP Write',
              metrics: [
                {
                  ...metricTypes.latency,
                  metric: 'fcp_resp_t_w',
                  label: 'FCP Write Latency',
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: false,
                },
              ],
              skipNull: true
            },
            cifs_read: {
              label: 'CIFS Read',
              metrics: [
                {
                  ...metricTypes.latency,
                  metric: 'cifs_resp_t_r',
                  label: 'CIFS Read Latency',
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: false,
                },
              ],
              skipNull: true
            },
            cifs_write: {
              label: 'CIFS Write',
              metrics: [
                {
                  ...metricTypes.latency,
                  metric: 'cifs_resp_t_w',
                  label: 'CIFS Write Latency',
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: false,
                },
              ],
              skipNull: true
            },
            nfs3_read: {
              label: 'NFS3 Read',
              metrics: [
                {
                  ...metricTypes.latency,
                  metric: 'nfs3_resp_t_r',
                  label: 'NFS3 Read Latency',
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: false,
                },
              ],
              skipNull: true
            },
            nfs3_write: {
              label: 'NFS3 Write',
              metrics: [
                {
                  ...metricTypes.latency,
                  metric: 'nfs3_resp_t_w',
                  label: 'NFS3 Write Latency',
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: false,
                },
              ],
              skipNull: true
            },
            nfs4_read: {
              label: 'NFS4 Read',
              metrics: [
                {
                  ...metricTypes.latency,
                  metric: 'nfs4_resp_t_r',
                  label: 'NFS4 Read Latency',
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: false,
                },
              ],
              skipNull: true
            },
            nfs4_write: {
              label: 'NFS4 Write',
              metrics: [
                {
                  ...metricTypes.latency,
                  metric: 'nfs4_resp_t_w',
                  label: 'NFS4 Write Latency',
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: false,
                },
              ],
              skipNull: true
            },
            nfs41_read: {
              label: 'NFS41 Read',
              metrics: [
                {
                  ...metricTypes.latency,
                  metric: 'nfs41_resp_t_r',
                  label: 'NFS41 Read Latency',
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: false,
                },
              ],
              skipNull: true
            },
            nfs41_write: {
              label: 'NFS41 Write',
              metrics: [
                {
                  ...metricTypes.latency,
                  metric: 'nfs41_resp_t_w',
                  label: 'NFS41 Write Latency',
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.items,
                  stacked: false,
                },
              ],
              skipNull: true
            },
          },
        },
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
        io_rate: {
          label: 'IO',
          skipNull: true,
          sort: {
            metric: null,
            order: 'max',
          },
          metrics: [
            {
              ...metricTypes.iops,
              metric: 'iscsi_io_rate',
              label: 'iSCSI IO',
              type: CHART_TYPE.area,
              stacked: true,
              order: 0,
            },
            {
              ...metricTypes.iops,
              metric: 'fcp_io_rate',
              label: 'FCP IO',
              type: CHART_TYPE.area,
              stacked: true,
              order: 1,
            },
            {
              ...metricTypes.iops,
              metric: 'cifs_io_rate',
              label: 'CIFS IO',
              type: CHART_TYPE.area,
              stacked: true,
              order: 2,
            },
            {
              ...metricTypes.iops,
              metric: 'nfs3_io_rate',
              label: 'NFS3 IO',
              type: CHART_TYPE.area,
              stacked: true,
              order: 3,
            },
            {
              ...metricTypes.iops,
              metric: 'nfs4_io_rate',
              label: 'NFS4 IO',
              type: CHART_TYPE.area,
              stacked: true,
              order: 4,
            },
            {
              ...metricTypes.iops,
              metric: 'nfs41_io_rate',
              label: 'NFS41 IO',
              type: CHART_TYPE.area,
              stacked: true,
              order: 5,
            },
          ],
        },
        io_read: {
          label: 'IO Read',
          skipNull: true,
          sort: {
            metric: null,
            order: 'max',
          },
          metrics: [
            {
              ...metricTypes.iops,
              metric: 'iscsi_read_io',
              label: 'iSCSI IO',
              type: CHART_TYPE.area,
              stacked: true,
              order: 0,
            },
            {
              ...metricTypes.iops,
              metric: 'fcp_read_io',
              label: 'FCP IO',
              type: CHART_TYPE.area,
              stacked: true,
              order: 1,
            },
            {
              ...metricTypes.iops,
              metric: 'cifs_read_io',
              label: 'CIFS IO',
              type: CHART_TYPE.area,
              stacked: true,
              order: 2,
            },
            {
              ...metricTypes.iops,
              metric: 'nfs3_read_io',
              label: 'NFS3 IO',
              type: CHART_TYPE.area,
              stacked: true,
              order: 3,
            },
            {
              ...metricTypes.iops,
              metric: 'nfs4_read_io',
              label: 'NFS4 IO',
              type: CHART_TYPE.area,
              stacked: true,
              order: 4,
            },
            {
              ...metricTypes.iops,
              metric: 'nfs41_read_io',
              label: 'NFS41 IO',
              type: CHART_TYPE.area,
              stacked: true,
              order: 5,
            },
          ],
        },
        io_write: {
          label: 'IO Write',
          skipNull: true,
          sort: {
            metric: null,
            order: 'max',
          },
          metrics: [
            {
              ...metricTypes.iops,
              metric: 'iscsi_write_io',
              label: 'iSCSI IO',
              type: CHART_TYPE.area,
              stacked: true,
              order: 0,
            },
            {
              ...metricTypes.iops,
              metric: 'fcp_write_io',
              label: 'FCP IO',
              type: CHART_TYPE.area,
              stacked: true,
              order: 1,
            },
            {
              ...metricTypes.iops,
              metric: 'cifs_write_io',
              label: 'CIFS IO',
              type: CHART_TYPE.area,
              stacked: true,
              order: 2,
            },
            {
              ...metricTypes.iops,
              metric: 'nfs3_write_io',
              label: 'NFS3 IO',
              type: CHART_TYPE.area,
              stacked: true,
              order: 3,
            },
            {
              ...metricTypes.iops,
              metric: 'nfs4_write_io',
              label: 'NFS4 IO',
              type: CHART_TYPE.area,
              stacked: true,
              order: 4,
            },
            {
              ...metricTypes.iops,
              metric: 'nfs41_write_io',
              label: 'NFS41 IO',
              type: CHART_TYPE.area,
              stacked: true,
              order: 5,
            },
          ],
        },
        data_rate: {
          label: 'Data',
          skipNull: true,
          sort: {
            metric: null,
            order: 'max',
          },
          metrics: [
            {
              ...metricTypes.throughput,
              metric: 'iscsi_data_rate',
              label: 'iSCSI Data',
              type: CHART_TYPE.area,
              stacked: true,
            },
            {
              ...metricTypes.throughput,
              metric: 'fcp_data_rate',
              label: 'FCP Data',
              type: CHART_TYPE.area,
              stacked: true,
            },
            {
              ...metricTypes.throughput,
              metric: 'cifs_data_rate',
              label: 'CIFS Data',
              type: CHART_TYPE.area,
              stacked: true,
            },
            {
              ...metricTypes.throughput,
              metric: 'nfs3_data_rate',
              label: 'NFS3 Data',
              type: CHART_TYPE.area,
              stacked: true,
            },
            {
              ...metricTypes.throughput,
              metric: 'nfs4_data_rate',
              label: 'NFS4 Data',
              type: CHART_TYPE.area,
              stacked: true,
            },
            {
              ...metricTypes.throughput,
              metric: 'nfs41_data_rate',
              label: 'NFS41 Data',
              type: CHART_TYPE.area,
              stacked: true,
            },
          ],
        },
        data_read: {
          label: 'Read',
          skipNull: true,
          sort: {
            metric: null,
            order: 'max',
          },
          metrics: [
            {
              ...metricTypes.throughput,
              metric: 'iscsi_read',
              label: 'iSCSI Data',
              type: CHART_TYPE.area,
              stacked: true,
            },
            {
              ...metricTypes.throughput,
              metric: 'fcp_read',
              label: 'FCP Data',
              type: CHART_TYPE.area,
              stacked: true,
            },
            {
              ...metricTypes.throughput,
              metric: 'cifs_read',
              label: 'CIFS Data',
              type: CHART_TYPE.area,
              stacked: true,
            },
            {
              ...metricTypes.throughput,
              metric: 'nfs3_read',
              label: 'NFS3 Data',
              type: CHART_TYPE.area,
              stacked: true,
            },
            {
              ...metricTypes.throughput,
              metric: 'nfs4_read',
              label: 'NFS4 Data',
              type: CHART_TYPE.area,
              stacked: true,
            },
            {
              ...metricTypes.throughput,
              metric: 'nfs41_read',
              label: 'NFS41 Data',
              type: CHART_TYPE.area,
              stacked: true,
            },
          ],
        },
        data_write: {
          label: 'Write',
          skipNull: true,
          sort: {
            metric: null,
            order: 'max',
          },
          metrics: [
            {
              ...metricTypes.throughput,
              metric: 'iscsi_write',
              label: 'iSCSI Data',
              type: CHART_TYPE.area,
              stacked: true,
            },
            {
              ...metricTypes.throughput,
              metric: 'fcp_write',
              label: 'FCP Data',
              type: CHART_TYPE.area,
              stacked: true,
            },
            {
              ...metricTypes.throughput,
              metric: 'cifs_write',
              label: 'CIFS Data',
              type: CHART_TYPE.area,
              stacked: true,
            },
            {
              ...metricTypes.throughput,
              metric: 'nfs3_write',
              label: 'NFS3 Data',
              type: CHART_TYPE.area,
              stacked: true,
            },
            {
              ...metricTypes.throughput,
              metric: 'nfs4_write',
              label: 'NFS4 Data',
              type: CHART_TYPE.area,
              stacked: true,
            },
            {
              ...metricTypes.throughput,
              metric: 'nfs41_write',
              label: 'NFS41 Data',
              type: CHART_TYPE.area,
              stacked: true,
            },
          ],
        },
        resp_t: {
          label: 'Latency',
          skipNull: true,
          metrics: [
            {
              ...metricTypes.latency,
              metric: 'iscsi_resp_t',
              label: 'iSCSI Latency',
              type: CHART_TYPE.line,
              stacked: false,
            },
            {
              ...metricTypes.latency,
              metric: 'fcp_resp_t',
              label: 'FCP Latency',
              type: CHART_TYPE.line,
              stacked: false,
            },
            {
              ...metricTypes.latency,
              metric: 'cifs_resp_t',
              label: 'CIFS Latency',
              type: CHART_TYPE.line,
              stacked: false,
            },
            {
              ...metricTypes.latency,
              metric: 'nfs3_resp_t',
              label: 'NFS3 Latency',
              type: CHART_TYPE.line,
              stacked: false,
            },
            {
              ...metricTypes.latency,
              metric: 'nfs4_resp_t',
              label: 'NFS4 Latency',
              type: CHART_TYPE.line,
              stacked: false,
            },
            {
              ...metricTypes.latency,
              metric: 'nfs41_resp_t',
              label: 'NFS41 Latency',
              type: CHART_TYPE.line,
              stacked: false,
            },
          ],
        },
        resp_t_r: {
          label: 'Latency Read',
          skipNull: true,
          metrics: [
            {
              ...metricTypes.latency,
              metric: 'iscsi_resp_t_r',
              label: 'iSCSI Latency',
              type: CHART_TYPE.line,
              stacked: false,
            },
            {
              ...metricTypes.latency,
              metric: 'fcp_resp_t_r',
              label: 'FCP Latency',
              type: CHART_TYPE.line,
              stacked: false,
            },
            {
              ...metricTypes.latency,
              metric: 'cifs_resp_t_r',
              label: 'CIFS Latency',
              type: CHART_TYPE.line,
              stacked: false,
            },
            {
              ...metricTypes.latency,
              metric: 'nfs3_resp_t_r',
              label: 'NFS3 Latency',
              type: CHART_TYPE.line,
              stacked: false,
            },
            {
              ...metricTypes.latency,
              metric: 'nfs4_resp_t_r',
              label: 'NFS4 Latency',
              type: CHART_TYPE.line,
              stacked: false,
            },
            {
              ...metricTypes.latency,
              metric: 'nfs41_resp_t_r',
              label: 'NFS41 Latency',
              type: CHART_TYPE.line,
              stacked: false,
            },
          ],
        },
        resp_t_w: {
          label: 'Latency Write',
          skipNull: true,
          metrics: [
            {
              ...metricTypes.latency,
              metric: 'iscsi_resp_t_w',
              label: 'iSCSI Latency',
              type: CHART_TYPE.line,
              stacked: false,
            },
            {
              ...metricTypes.latency,
              metric: 'fcp_resp_t_w',
              label: 'FCP Latency',
              type: CHART_TYPE.line,
              stacked: false,
            },
            {
              ...metricTypes.latency,
              metric: 'cifs_resp_t_w',
              label: 'CIFS Latency',
              type: CHART_TYPE.line,
              stacked: false,
            },
            {
              ...metricTypes.latency,
              metric: 'nfs3_resp_t_w',
              label: 'NFS3 Latency',
              type: CHART_TYPE.line,
              stacked: false,
            },
            {
              ...metricTypes.latency,
              metric: 'nfs4_resp_t_w',
              label: 'NFS4 Latency',
              type: CHART_TYPE.line,
              stacked: false,
            },
            {
              ...metricTypes.latency,
              metric: 'nfs41_resp_t_w',
              label: 'NFS41 Latency',
              type: CHART_TYPE.line,
              stacked: false,
            },
          ],
        },
        capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        /*
        read_io: this.tabs.single.io.read_io,
        write_io: this.tabs.single.io.write_io,
        data_read: this.tabs.single.data.read,
        data_write: this.tabs.single.data.write,
        resp_t_r: this.tabs.single.resp_t.resp_t_r,
        resp_t_w: this.tabs.single.resp_t.resp_t_w,
        */
      },
    },
    volume: {
      label: 'Volume',
      top: defaultStorageTops,
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        block_size: storagePages.totals.block_size,
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            inodes_allocated: {
              label: 'Inode usage %',
              metrics: [
                {
                  ...metricTypes.percent,
                  metric: 'inodes_allocated_percent',
                  label: 'inode %',
                  type: CHART_TYPE.line,
                  stacked: false,
                },
              ]
            },
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        data_read: storageTabs.single.data.read,
        data_write: storageTabs.single.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        // capacity: this.tabs.single.capacity.sum_capacity,
        capacity: {
          label: 'Capacity',
          //skipNull: true,
          metrics: [
            {
              ...storageMetrics.capacity_used,
              type: CHART_TYPE.area,
              stacked: true,
              order: 0,
            },
            {
              ...storageMetrics.capacity_free,
              type: CHART_TYPE.area,
              stacked: true,
              color: Color.palette.green,
              order: 1,
            },
            {
              ...storageMetrics.snapshot_capacity_used,
              type: CHART_TYPE.line,
              stacked: false,
              order: 2,
              color: Color.palette.redDark,
            },
            {
              ...storageMetrics.capacity_total,
              type: CHART_TYPE.line,
              stacked: false,
              order: 3,
              color: Color.palette.black,
            },
          ],
        },
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        snapshot_capacity_used: storageTabs.single.capacity.snapshot_capacity_used,
        inodes_allocated: {
          label: 'Inode usage %',
          metrics: [
            {
              ...metricTypes.percent,
              metric: 'inodes_allocated_percent',
              label: 'inode %',
              type: CHART_TYPE.area,
              stacked: false,
            },
          ]
        },
      },
      metrics: {
        snapshot_capacity_used_percent: storageMetrics.snapshot_capacity_used_percent,
        snapshot_reserve_used_percent: storageMetrics.snapshot_reserve_used_percent,
      },
    },
    lun: {
      label: "LUN",
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        data_read: storageTabs.single.data.read,
        data_write: storageTabs.single.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
      },
    },
    qtree: {
      label: "Qtree",
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        capacity: {
          label: 'Quota',
          tabs: {
            sum_used_quota: {
              label: 'Used',
              metrics: [
                {
                  ...storageMetrics.capacity_used,
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: false,
                  order: 1,
                },
                {
                  ...storageMetrics.capacity_total,
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: false,
                  color: Color.palette.green,
                  label: 'Hard quota',
                  order: 0,
                },
              ],
            },
            used_percent: {
              label: 'Used %',
              metrics: [
                {
                  ...storageMetrics.capacity_used_percent,
                  type: CHART_TYPE.line,
                  stacked: false,
                  order: 0,
                },
              ],
            },
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        data_read: storageTabs.single.data.read,
        data_write: storageTabs.single.data.write,
        used_quota: {
          label: 'Used',
          metrics: [
            {
              ...storageMetrics.capacity_used,
              type: CHART_TYPE.area,
              stacked: false,
              order: 1,
            },
            {
              ...storageMetrics.capacity_total,
              type: CHART_TYPE.area,
              stacked: false,
              color: Color.palette.green,
              label: 'Hard quota',
              order: 0,
            },
          ],
        },
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
      },
    },
    drive: {
      label: 'Drive',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total,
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
        resp_t: storageTabs.single.resp_t.resp_t,
      },
    },
    fcport: {
      label: 'Port (FC)',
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
        data_read: storageTabs.single.data.read,
        data_write: storageTabs.single.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
      },
    },
    ethport: {
      label: 'Port (ETH)',
      totals: {
        data: storagePages.totals.data,
        packet: {
          label: 'Packet',
          tabs: {
            packet_rate: storageTabs.totals.network.packet_rate,
            read_packet: storageTabs.totals.network.read_packet,
            write_packet: storageTabs.totals.network.write_packet,
          }
        },
        error: {
          label: 'Error',
          tabs: {
            read_error: storageTabs.totals.network.read_error,
            write_error: storageTabs.totals.network.write_error,
          }
        },
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        packet_rate: storageTabs.single.network.packet_rate,
        read_packet: storageTabs.single.network.read_packet,
        write_packet: storageTabs.single.network.write_packet,
        read_error: storageTabs.single.network.read_error,
        write_error: storageTabs.single.network.write_error,
      }
    },
    snapshot: {
      label: "Snapshot",
      cleanup: 3600,
      excludedTools: { all: true },
      configuration: {
        name: storageConfigurations.name,
        source_volume: storageConfigurations.source_volume,
        start_time: storageConfigurations.start_time,
        logical_capacity_total: storageConfigurations.logical_capacity_total,
        physical_capacity_used: storageConfigurations.physical_capacity_used
      },
      totals: {},
      single: {},
      metrics: {},
    },
  }
};
