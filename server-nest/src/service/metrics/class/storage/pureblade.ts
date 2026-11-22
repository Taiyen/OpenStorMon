import { CHART_TYPE, METRIC_AGGREGATE } from '@const/pageResponse.constants';
import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { IFullMetric, ITechnologyHwType } from '../../Classes';
import { MetricAggregate } from "@dto/pageResponse.dto";
import { IStorageSubsystem } from './common/types';
import { storageConfigurations, storageDefaultConfiguration, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { defaultTemplate } from './common/shared';
import { storageTabs } from './common/tabs';

// for pureblade protocol, no items in menu for total graphs -> only one item in protocol use sum for total graphs without items in legend
// could be used for other total graphs with single item
export const withAggregate = <T extends { metrics: IFullMetric[]; }>(tab: T, aggregate: MetricAggregate): T =>
  ({ ...tab, metrics: tab.metrics.map(metric => ({ ...metric, aggregate })) });

export const pureblade: ITechnologyHwType<IStorageSubsystem> = {
  label: 'PureStorage Blade',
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
        id: storageConfigurations.id,
        ...storageDefaultConfiguration,
      },
      metrics: {
        io_rate: storageMetrics.io_rate,
        data_rate: storageMetrics.data_rate,
        resp_t: storageMetrics.resp_t,
        capacity_total: storageMetrics.capacity_total,
        capacity_used: storageMetrics.capacity_used,
        capacity_free: storageMetrics.capacity_free,
        capacity_used_percent: storageMetrics.capacity_used_percent,
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['model', 'version', 'id', 'serial', '<vendor>'] },
          },
          healthStatus: true,
          capacity: true,
          environment: ['pool', 'bucket']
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
        ],
        performanceTable: {
          subsystem: 'bucket',
          metrics: ['io_rate', 'read_io', 'write_io', 'data_rate', 'read', 'write', 'resp_t', 'resp_t_r', 'resp_t_w']
        }
      },
      template: defaultTemplate
    },
    pool: {
      label: 'Pool',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        capacity: {
          label: 'Capacity',
          tabs: {
            sum_capacity_virtual: storageTabs.totals.capacity.sum_capacity_virtual,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            data_reduction: storageTabs.totals.capacity.data_reduction_ratio,
          },
        },
        block_size: storagePages.totals.block_size,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        sum_capacity_virtual: storageTabs.single.capacity.sum_capacity_virtual,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        data_reduction: storageTabs.single.capacity.data_reduction_ratio,
      }
    },
    protocol: {
      label: 'Protocol',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            sum_nfs: {
              label: 'NFS R/W',
              metrics: [
                {
                  ...storageMetrics.nfs_read_ops,
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: false,
                  order: 0,
                },
                {
                  ...storageMetrics.nfs_write_ops,
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: false,
                  order: 0,
                },
              ],
            },
            nfs_ops_rate: { ...withAggregate(storageTabs.totals.protocol.nfs, METRIC_AGGREGATE.sum), label: 'NFS', },
            nfs_read_ops: { ...withAggregate(storageTabs.totals.protocol.nfs_read_ops, METRIC_AGGREGATE.sum), label: 'NFS Read', },
            nfs_write_ops: { ...withAggregate(storageTabs.totals.protocol.nfs_write_ops, METRIC_AGGREGATE.sum), label: 'NFS Write', },
            sum_smb_ops: withAggregate(storageTabs.totals.protocol.sum_smb_ops, METRIC_AGGREGATE.sum),
            smb_ops_rate: { ...withAggregate(storageTabs.totals.protocol.smb_ops_rate, METRIC_AGGREGATE.sum), label: 'SMB', },
            smb_read_ops: { ...withAggregate(storageTabs.totals.protocol.smb_read_ops, METRIC_AGGREGATE.sum), label: 'SMB Read', },
            smb_write_ops: { ...withAggregate(storageTabs.totals.protocol.smb_write_ops, METRIC_AGGREGATE.sum), label: 'SMB Write', },
            sum_s3_ops: withAggregate(storageTabs.totals.protocol.sum_s3_ops, METRIC_AGGREGATE.sum),
            s3_read_ops: { ...withAggregate(storageTabs.totals.protocol.s3_read_ops, METRIC_AGGREGATE.sum), label: 'S3 Read', },
            s3_write_ops: { ...withAggregate(storageTabs.totals.protocol.s3_write_ops, METRIC_AGGREGATE.sum), label: 'S3 Write', },
          },
        },
        data: {
          label: 'Data',
          tabs: {
            nfs_total_data: { ...withAggregate(storageTabs.totals.protocol.sum_nfs_data, METRIC_AGGREGATE.sum), label: 'NFS R/W', },
            nfs_rate_data: { ...withAggregate(storageTabs.totals.protocol.nfs_data, METRIC_AGGREGATE.sum), label: 'NFS', },
            nfs_read: { ...withAggregate(storageTabs.totals.protocol.nfs_read, METRIC_AGGREGATE.sum), label: 'NFS Read', },
            nfs_write: { ...withAggregate(storageTabs.totals.protocol.nfs_write, METRIC_AGGREGATE.sum), label: 'NFS Write', },
            smb_total_data: { ...withAggregate(storageTabs.totals.protocol.sum_smb_data, METRIC_AGGREGATE.sum), label: 'SMB R/W', },
            smb_rate_data: { ...withAggregate(storageTabs.totals.protocol.smb_data_rate, METRIC_AGGREGATE.sum), label: 'SMB', },
            smb_read: { ...withAggregate(storageTabs.totals.protocol.smb_read, METRIC_AGGREGATE.sum), label: 'SMB Read', },
            smb_write: { ...withAggregate(storageTabs.totals.protocol.smb_write, METRIC_AGGREGATE.sum), label: 'SMB Write', },
          },
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            sum_nfs_resp_t: withAggregate(storageTabs.totals.protocol.sum_nfs_resp_t, METRIC_AGGREGATE.sum),
            nfs_resp_t: { ...withAggregate(storageTabs.totals.protocol.nfs_resp_t, METRIC_AGGREGATE.sum), label: 'NFS', },
            nfs_resp_t_r: { ...withAggregate(storageTabs.totals.protocol.nfs_resp_t_r, METRIC_AGGREGATE.sum), label: 'NFS Read', },
            nfs_resp_t_w: { ...withAggregate(storageTabs.totals.protocol.nfs_resp_t_w, METRIC_AGGREGATE.sum), label: 'NFS Write', },
            sum_smb_resp_t: { ...withAggregate(storageTabs.totals.protocol.sum_smb_resp_t, METRIC_AGGREGATE.sum), label: 'SMB R/W', },
            smb_resp_t: { ...withAggregate(storageTabs.totals.protocol.smb_resp_t, METRIC_AGGREGATE.sum), label: 'SMB', },
            smb_resp_t_r: { ...withAggregate(storageTabs.totals.protocol.smb_resp_t_r, METRIC_AGGREGATE.sum), label: 'SMB Read', },
            smb_resp_t_w: { ...withAggregate(storageTabs.totals.protocol.smb_resp_t_w, METRIC_AGGREGATE.sum), label: 'SMB Write', },
            sum_s3_resp_t: withAggregate(storageTabs.totals.protocol.sum_s3_resp_t, METRIC_AGGREGATE.sum),
            s3_resp_t: { ...withAggregate(storageTabs.totals.protocol.s3_resp_t, METRIC_AGGREGATE.sum), label: 'S3', },
            s3_resp_t_r: { ...withAggregate(storageTabs.totals.protocol.s3_resp_t_r, METRIC_AGGREGATE.sum), label: 'S3 Read', },
            s3_resp_t_w: { ...withAggregate(storageTabs.totals.protocol.s3_resp_t_w, METRIC_AGGREGATE.sum), label: 'S3 Write', },
          },
        },
      },
      single: {},
      metrics: {
        nfs_ops_rate: storageMetrics.nfs_ops_rate,
        nfs_read_ops: storageMetrics.nfs_read_ops,
        nfs_write_ops: storageMetrics.nfs_write_ops,
        nfs_data_rate: storageMetrics.nfs_data_rate,
        nfs_read: storageMetrics.nfs_read,
        nfs_write: storageMetrics.nfs_write,
        nfs_resp_t: storageMetrics.nfs_resp_t,
        nfs_resp_t_r: storageMetrics.nfs_resp_t_r,
        nfs_resp_t_w: storageMetrics.nfs_resp_t_w,
        smb_ops_rate: storageMetrics.smb_ops_rate,
        smb_read_ops: storageMetrics.smb_read_ops,
        smb_write_ops: storageMetrics.smb_write_ops,
        smb_data_rate: storageMetrics.smb_data_rate,
        smb_read: storageMetrics.smb_read,
        smb_write: storageMetrics.smb_write,
        smb_resp_t: storageMetrics.smb_resp_t,
        smb_resp_t_r: storageMetrics.smb_resp_t_r,
        smb_resp_t_w: storageMetrics.smb_resp_t_w,
        s3_ops_rate: storageMetrics.s3_ops_rate,
        s3_read_ops: storageMetrics.s3_read_ops,
        s3_write_ops: storageMetrics.s3_write_ops,
        s3_resp_t: storageMetrics.s3_resp_t,
        s3_resp_t_r: storageMetrics.s3_resp_t_r,
        s3_resp_t_w: storageMetrics.s3_resp_t_w,
      }
    },
    fs: {
      label: 'FS',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        capacity: {
          label: 'Capacity',
          tabs: {
            total: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            snapshot_capacity_used: storageTabs.totals.capacity.snapshot_capacity_used,
            data_reduction_ratio: storageTabs.totals.capacity.data_reduction_ratio,
            physical_capacity_pureblade: storageTabs.totals.capacity.physical_capacity_pureblade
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
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used: storageTabs.single.capacity.capacity_used,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        snapshot_capacity_used: storageTabs.single.capacity.snapshot_capacity_used,
        data_reduction_ratio: storageTabs.single.capacity.data_reduction_ratio,
        physical_capacity_pureblade: storageTabs.single.capacity.physical_capacity_pureblade,
      }
    },
    bucket: {
      label: 'Bucket',
      totals: {
        io: storagePages.totals.io,
        data: storagePages.totals.data,
        resp_t: storagePages.totals.resp_t,
        capacity: {
          label: 'Capacity',
          tabs: {
            used: storageTabs.totals.capacity.used,
            snapshot_capacity_used: storageTabs.totals.capacity.snapshot_capacity_used,
            virtual_capacity_used: storageTabs.totals.capacity.used_virtual,
            data_reduction_ratio: storageTabs.totals.capacity.data_reduction_ratio,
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
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        snapshot_capacity_used: storageTabs.single.capacity.snapshot_capacity_used,
        virtual_capacity_used: storageTabs.single.capacity.used_virtual,
        data_reduction_ratio: storageTabs.single.capacity.data_reduction_ratio,
      },
    },
  },
};
