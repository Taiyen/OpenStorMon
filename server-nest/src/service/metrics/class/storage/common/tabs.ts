import { CHART_TYPE, METRIC_AGGREGATE } from '@const/pageResponse.constants';
import { Color } from '@const/color.constants';
import { ITabsDefinitions } from './types';
import { storageMetrics } from './metrics';

export const storageTabs: ITabsDefinitions = {
  totals: {
    count: {
      put: {
        label: 'Put',
        metrics: [
          {
            ...storageMetrics.put,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      put_size: {
        label: 'Put size',
        metrics: [
          {
            ...storageMetrics.put_size,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      get: {
        label: 'Get',
        metrics: [
          {
            ...storageMetrics.get,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      get_size: {
        label: 'Get size',
        metrics: [
          {
            ...storageMetrics.get_size,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      request: {
        label: 'Request',
        metrics: [
          {
            ...storageMetrics.request,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      request_forward: {
        label: 'Request forward',
        metrics: [
          {
            ...storageMetrics.forward_req,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      request_client: {
        label: 'Request client',
        metrics: [
          {
            ...storageMetrics.client_req,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      request_failed: {
        label: 'Request failed',
        metrics: [
          {
            ...storageMetrics.failed_req,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      request_rate: {
        label: 'Sum',
        metrics: [
          {
            ...storageMetrics.request_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      get_request_rate: {
        label: 'GET',
        metrics: [
          {
            ...storageMetrics.get_request_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      post_request_rate: {
        label: 'POST',
        metrics: [
          {
            ...storageMetrics.post_request_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      unknown_request_rate: {
        label: 'Unknown',
        metrics: [
          {
            ...storageMetrics.unknown_request_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_request_rate: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.get_request_rate,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.post_request_rate,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 1,
          },
          {
            ...storageMetrics.unknown_request_rate,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 2,
          },
        ],
      },
      sum_directory: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.commit,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.merge,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.fetch,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 2,
          },
          {
            ...storageMetrics.split,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 3,
          },
        ],
      },
      sum_inodes: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.inodes_pinned,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.inodes_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.inodes_exported,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 2,
          },
        ],
      },
      sum_inodes_gpfs: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.inodes_allocated,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.inodes_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.inodes_max,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 2,
          },
        ],
      },
      inodes: {
        label: 'Inodes',
        metrics: [
          {
            ...storageMetrics.inodes_max,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.inodes,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 1,
          },
        ],
      },
      inodes_max: {
        label: 'Max',
        metrics: [
          {
            ...storageMetrics.inodes_max,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      inodes_allocated: {
        label: 'Allocated',
        metrics: [
          {
            ...storageMetrics.inodes_allocated,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 1,
          },
        ],
      },
      inodes_free: {
        label: 'Free',
        metrics: [
          {
            ...storageMetrics.inodes_free,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 1,
          },
        ],
      },
      caps: {
        label: 'Caps',
        metrics: [
          {
            ...storageMetrics.inodes_with_caps,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    trans: {
      submit: {
        label: 'Transaction submit',
        metrics: [
          {
            ...storageMetrics.submit,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      sync: {
        label: 'Transaction sync',
        metrics: [
          {
            ...storageMetrics.sync,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      }
    },
    iscsi_resp_t: {
      total: {
        label: 'ISCSI Total',
        metrics: [
          {
            ...storageMetrics.iscsi_resp_t,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.palette.redDark
          },
        ],
      },
      read: {
        label: 'ISCSI Read',
        metrics: [
          {
            ...storageMetrics.iscsi_resp_t_r,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.palette.redDark
          },
        ],
      },
      write: {
        label: 'ISCSI Write',
        metrics: [
          {
            ...storageMetrics.iscsi_resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.palette.blueDark
          },
        ],
      },
    },
    fc_resp_t: {
      total: {
        label: 'FC Total',
        metrics: [
          {
            ...storageMetrics.fc_resp_t,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.palette.redDark
          },
        ],
      },
      read: {
        label: 'FC Read',
        metrics: [
          {
            ...storageMetrics.fc_resp_t_r,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.palette.redDark
          },
        ],
      },
      write: {
        label: 'FC Write',
        metrics: [
          {
            ...storageMetrics.fc_resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.palette.blueDark
          },
        ],
      },
    },
    io: {
      total: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.read_io,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.write_io,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: -1,
          },
        ],
      },
      total_b: {
        label: 'Total Back-end',
        metrics: [
          {
            ...storageMetrics.read_io_b,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.write_io_b,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: -1,
          },
        ],
      },
      sum_io: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.read_io,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.write_io,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
        ],
      },
      sum_io_rate: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.io_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_io_b: {
        label: 'Total Back-end',
        metrics: [
          {
            ...storageMetrics.read_io_b,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.write_io_b,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
        ],
      },
      aggregated: {
        label: 'Sum',
        metrics: [
          {
            ...storageMetrics.io_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      aggregated_b: {
        label: 'Aggregated Back-end',
        metrics: [
          {
            ...storageMetrics.io_rate_b,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      read: {
        label: 'Read',
        metrics: [
          {
            ...storageMetrics.read_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      read_b: {
        label: 'Read Back-end',
        metrics: [
          {
            ...storageMetrics.read_io_b,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      write: {
        label: 'Write',
        metrics: [
          {
            ...storageMetrics.write_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      write_total_pure: {
        label: 'Write',
        metrics: [
          {
            ...storageMetrics.local_write_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.mirrored_write_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
        ],
      },
      write_b: {
        label: 'Write Back-end',
        metrics: [
          {
            ...storageMetrics.write_io_b,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      pending: {
        label: 'Pending',
        metrics: [
          {
            ...storageMetrics.io_pending,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      local_write: {
        label: 'Local Write',
        metrics: [
          {
            ...storageMetrics.local_write_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      mirrored_write: {
        label: 'Mirrored Write',
        metrics: [
          {
            ...storageMetrics.mirrored_write_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      initiator: {
        label: 'Initiator IO',
        metrics: [
          {
            ...storageMetrics.initiator_io_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      un_read_io: {
        label: 'Unaligned IO read',
        metrics: [
          {
            ...storageMetrics.un_read_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      un_write_io: {
        label: 'Unaligned IO write',
        metrics: [
          {
            ...storageMetrics.un_write_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_total_io_type: {
        label: 'IO Total Type',
        metrics: [
          {
            ...storageMetrics.hdfs_io_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.ops_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
            label: "File Total"
          },
        ],
      },
      sum_total_io_object_type: {
        label: 'IO Total Type',
        metrics: [
          {
            ...storageMetrics.hdfs_io_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.ops_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
            label: "File Total"
          },
          {
            ...storageMetrics.object_io_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 2,
          },

        ],
      },
      sum_read_io_type: {
        label: 'IO Read Type',
        metrics: [
          {
            ...storageMetrics.hdfs_read_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.read_ops,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
            label: "File Read"
          },
        ],
      },
      sum_read_io_object_type: {
        label: 'IO Read Type',
        metrics: [
          {
            ...storageMetrics.hdfs_read_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.read_ops,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
            label: "File Read"
          },
          {
            ...storageMetrics.object_read_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 2,
          },
        ],
      },
      sum_write_io_type: {
        label: 'IO Write Type',
        metrics: [
          {
            ...storageMetrics.hdfs_write_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.write_ops,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
            label: "File Write"
          },
        ],
      },
      sum_write_io_object_type: {
        label: 'IO Write Type',
        metrics: [
          {
            ...storageMetrics.hdfs_write_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.write_ops,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
            label: "File Write"
          },
          {
            ...storageMetrics.object_write_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 2,
          },
        ],
      },
      hdfs_io_rate: {
        label: 'HDFS Total',
        metrics: [
          {
            ...storageMetrics.hdfs_io_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      hdfs_read_io: {
        label: 'HDFS Read',
        metrics: [
          {
            ...storageMetrics.hdfs_read_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      hdfs_write_io: {
        label: 'HDFS Write',
        metrics: [
          {
            ...storageMetrics.hdfs_write_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      object_io_rate: {
        label: 'Object Total',
        metrics: [
          {
            ...storageMetrics.object_io_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      object_read_io: {
        label: 'Object Read',
        metrics: [
          {
            ...storageMetrics.object_read_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      object_write_io: {
        label: 'Object Write',
        metrics: [
          {
            ...storageMetrics.object_write_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_mod: {
        label: 'Mod', // read-modify-write
        metrics: [
          {
            ...storageMetrics.read_modify_write_io,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      nsd_read_io: {
        label: 'IO Read',
        metrics: [
          {
            ...storageMetrics.nsd_read_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nsd_write_io: {
        label: 'IO Write',
        metrics: [
          {
            ...storageMetrics.nsd_write_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_nsd_io: {
        label: 'IO Total',
        metrics: [
          {
            ...storageMetrics.nsd_read_io,
            label: 'NSD IO Read',
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.nsd_write_io,
            label: 'NSD IO Write',
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 1,
          },
        ],
      },
      nsd_io_rate: {
        label: 'IO Total',
        metrics: [
          {
            ...storageMetrics.nsd_io_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },

      fs_read_io: {
        label: 'IO Read',
        metrics: [
          {
            ...storageMetrics.fs_read_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      fs_write_io: {
        label: 'IO Write',
        metrics: [
          {
            ...storageMetrics.fs_write_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      fs_io_rate: {
        label: 'IO Total',
        metrics: [
          {
            ...storageMetrics.fs_io_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      forward_io_rate: {
        label: 'Forward Total',
        metrics: [
          {
            ...storageMetrics.forward_io_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
    },
    block_size: {
      total: {
        label: 'Average',
        metrics: [
          {
            ...storageMetrics.block_size,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      read: {
        label: 'Read',
        metrics: [
          {
            ...storageMetrics.block_size_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      write: {
        label: 'Write',
        metrics: [
          {
            ...storageMetrics.block_size_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      total_b: {
        label: 'Average back-end',
        metrics: [
          {
            ...storageMetrics.block_size_b,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      read_b: {
        label: 'Read back-end',
        metrics: [
          {
            ...storageMetrics.block_size_r_b,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      write_b: {
        label: 'Write back-end',
        metrics: [
          {
            ...storageMetrics.block_size_w_b,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    ops: {
      sum_ops: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.read_ops,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.write_ops,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 1,
          },
        ],
      },
      total: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.ops_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      read: {
        label: 'Read',
        metrics: [
          {
            ...storageMetrics.read_ops,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      write: {
        label: 'Write',
        metrics: [
          {
            ...storageMetrics.write_ops,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      other: {
        label: 'Other',
        metrics: [
          {
            ...storageMetrics.other_ops_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      aggregated: {
        label: 'Sum',
        metrics: [
          {
            ...storageMetrics.ops_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nfs41_total: {
        label: 'NFSv4.1 Total',
        metrics: [
          {
            ...storageMetrics.nfs41_ops_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nfs41_read: {
        label: 'NFSv4.1 Read',
        metrics: [
          {
            ...storageMetrics.nfs41_read_ops,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nfs41_write: {
        label: 'NFSv4.1 Write',
        metrics: [
          {
            ...storageMetrics.nfs41_write_ops,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nfs3_total: {
        label: 'NFSv3 Total',
        metrics: [
          {
            ...storageMetrics.nfs3_ops_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nfs3_read: {
        label: 'NFSv3 Read',
        metrics: [
          {
            ...storageMetrics.nfs3_read_ops,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nfs3_write: {
        label: 'NFSv3 Write',
        metrics: [
          {
            ...storageMetrics.nfs3_write_ops,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      smb2_read: {
        label: 'SMB2 Read',
        metrics: [
          {
            ...storageMetrics.smb2_read_ops,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      smb2_write: {
        label: 'SMB2 Write',
        metrics: [
          {
            ...storageMetrics.smb2_write_ops,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_ops_other: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.read_ops,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.write_ops,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.other_ops_rate,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
        ],
      },
      sum_ops_request: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.get_ops_rate,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.put_ops_rate,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.delete_ops_rate,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
        ],
      },
      get_ops_rate: {
        label: 'GET',
        metrics: [
          {
            ...storageMetrics.get_ops_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          }
        ],
      },
      put_ops_rate: {
        label: 'PUT',
        metrics: [
          {
            ...storageMetrics.put_ops_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          }
        ],
      },
      delete_ops_rate: {
        label: 'DELETE',
        metrics: [
          {
            ...storageMetrics.delete_ops_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          }
        ],
      },
      relocation_ops_rate: {
        label: 'Relocation',
        metrics: [
          {
            ...storageMetrics.relocation_ops_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          }
        ],
      },
      reclaim_size: {
        label: 'Reclaim Size',
        metrics: [
          {
            ...storageMetrics.reclaim_size,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          }
        ],
      },
      nfs2_ops_rate: {
        label: 'NFSv2 Total',
        metrics: [
          {
            ...storageMetrics.nfs2_ops_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nfs40_ops_rate: {
        label: 'NFSv4.0 Total',
        metrics: [
          {
            ...storageMetrics.nfs40_ops_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      smb20_ops_rate: {
        label: 'SMBv2.0 Total',
        metrics: [
          {
            ...storageMetrics.smb20_ops_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      smb21_ops_rate: {
        label: 'SMBv2.1 Total',
        metrics: [
          {
            ...storageMetrics.smb21_ops_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      smb30_ops_rate: {
        label: 'SMBv3.0 Total',
        metrics: [
          {
            ...storageMetrics.smb30_ops_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
    },
    data: {
      sum_data: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.read,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.write,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 1,
          },
        ],
      },
      sum_data_b: {
        label: 'Total Back-end',
        metrics: [
          {
            ...storageMetrics.read_b,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.write_b,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 1,
          },
        ],
      },
      write_total_pure: {
        label: 'Write',
        metrics: [
          {
            ...storageMetrics.local_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.mirrored_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
        ],
      },
      sum_data_request: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.get_data_rate,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.put_data_rate,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 1,
          },
        ],
      },
      total: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.data_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_data_rate: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.data_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
        ],
      },
      total_b: {
        label: 'Total Back-end',
        metrics: [
          {
            ...storageMetrics.data_rate_b,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      aggregated: {
        label: 'Sum',
        metrics: [
          {
            ...storageMetrics.data_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      aggregated_b: {
        label: 'Aggregated Back-end',
        metrics: [
          {
            ...storageMetrics.data_rate_b,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      read: {
        label: 'Read',
        metrics: [
          {
            ...storageMetrics.read,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      write: {
        label: 'Write',
        metrics: [
          {
            ...storageMetrics.write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      read_b: {
        label: 'Read Back-end',
        metrics: [
          {
            ...storageMetrics.read_b,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      write_b: {
        label: 'Write Back-end',
        metrics: [
          {
            ...storageMetrics.write_b,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      dedupe_ratio: {
        label: 'Dedupe Ratio',
        metrics: [
          {
            ...storageMetrics.dedupe_ratio,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      stream_rate: {
        label: 'Stream',
        metrics: [
          {
            ...storageMetrics.stream_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      logical_data_read: {
        label: 'Logical Read',
        metrics: [
          {
            ...storageMetrics.logical_data_read,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      logical_data_write: {
        label: 'Logical Write',
        metrics: [
          {
            ...storageMetrics.logical_data_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      logical_data_rate: {
        label: 'Logical Data Rate',
        metrics: [
          {
            ...storageMetrics.logical_data_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      local_write: {
        label: 'Local Write',
        metrics: [
          {
            ...storageMetrics.local_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      mirrored_write: {
        label: 'Mirrored Write',
        metrics: [
          {
            ...storageMetrics.mirrored_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      scanned_srcs: {
        label: 'Scanned Sources',
        metrics: [
          {
            ...storageMetrics.scanned_srcs,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      client_total: {
        label: 'Client Total',
        metrics: [
          {
            ...storageMetrics.client_total,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      client_in: {
        label: 'Client In',
        metrics: [
          {
            ...storageMetrics.client_in,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      client_out: {
        label: 'Client Out',
        metrics: [
          {
            ...storageMetrics.client_out,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      slicestor_total: {
        label: 'Slicestor Total',
        metrics: [
          {
            ...storageMetrics.slicestor_total,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      slicestor_in: {
        label: 'Slicestor In',
        metrics: [
          {
            ...storageMetrics.slicestor_in,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      slicestor_out: {
        label: 'Slicestor Out',
        metrics: [
          {
            ...storageMetrics.slicestor_out,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      initiator: {
        label: 'Initiator Data',
        metrics: [
          {
            ...storageMetrics.initiator_data_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      file_data_rate: {
        label: 'File Data',
        metrics: [
          {
            ...storageMetrics.file_data_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      file_read: {
        label: 'File Read',
        metrics: [
          {
            ...storageMetrics.file_read,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      file_write: {
        label: 'File Write',
        metrics: [
          {
            ...storageMetrics.file_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nfs41_data_rate: {
        label: 'NFSv4.1 Data',
        metrics: [
          {
            ...storageMetrics.nfs41_data_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nfs41_read: {
        label: 'NFSv4.1 Read',
        metrics: [
          {
            ...storageMetrics.nfs41_read,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nfs41_write: {
        label: 'NFSv4.1 Write',
        metrics: [
          {
            ...storageMetrics.nfs41_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nfs3_data_rate: {
        label: 'NFSv3 Data',
        metrics: [
          {
            ...storageMetrics.nfs3_data_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nfs3_read: {
        label: 'NFSv3 Read',
        metrics: [
          {
            ...storageMetrics.nfs3_read,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nfs3_write: {
        label: 'NFSv3 Write',
        metrics: [
          {
            ...storageMetrics.nfs3_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      smb2_data_rate: {
        label: 'SMB2 Data',
        metrics: [
          {
            ...storageMetrics.smb2_data_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      smb2_read: {
        label: 'SMB2 Read',
        metrics: [
          {
            ...storageMetrics.smb2_read,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      smb2_write: {
        label: 'SMB2 Write',
        metrics: [
          {
            ...storageMetrics.smb2_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_total_data_type: {
        label: 'Data Total Type',
        metrics: [
          {
            ...storageMetrics.hdfs_data_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.file_data_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.object_data_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 2,
          },
        ],
      },
      sum_read_data_type: {
        label: 'Data Read Type',
        metrics: [
          {
            ...storageMetrics.hdfs_read,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.file_read,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.object_read,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 2,
          },
        ],
      },
      sum_write_data_type: {
        label: 'Data Write Type',
        metrics: [
          {
            ...storageMetrics.hdfs_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.file_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.object_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 2,
          },
        ],
      },
      hdfs_data_rate: {
        label: 'HDFS Total',
        metrics: [
          {
            ...storageMetrics.hdfs_data_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      hdfs_read: {
        label: 'HDFS Read',
        metrics: [
          {
            ...storageMetrics.hdfs_read,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      hdfs_write: {
        label: 'HDFS Write',
        metrics: [
          {
            ...storageMetrics.hdfs_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      object_data_rate: {
        label: 'Object Total',
        metrics: [
          {
            ...storageMetrics.object_data_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      object_read: {
        label: 'Object Read',
        metrics: [
          {
            ...storageMetrics.object_read,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      object_write: {
        label: 'Object Write',
        metrics: [
          {
            ...storageMetrics.object_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      data_in: {
        label: 'IN',
        metrics: [
          {
            ...storageMetrics.data_in,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      data_out: {
        label: 'OUT',
        metrics: [
          {
            ...storageMetrics.data_out,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      data_rw_in: {
        label: 'Mod IN',
        metrics: [
          {
            ...storageMetrics.data_rw_in,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      data_rw_out: {
        label: 'Mod OUT',
        metrics: [
          {
            ...storageMetrics.data_rw_out,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_nsd_data: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.nsd_read,
            label: 'NSD Read',
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.nsd_write,
            label: 'NSD Write',
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 1,
          },
        ],
      },
      nsd_total: {
        label: 'Data Total',
        metrics: [
          {
            ...storageMetrics.nsd_data_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nsd_read: {
        label: 'Data Read',
        metrics: [
          {
            ...storageMetrics.nsd_read,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nsd_write: {
        label: 'Data Write',
        metrics: [
          {
            ...storageMetrics.nsd_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      fs_total: {
        label: 'Data Total',
        metrics: [
          {
            ...storageMetrics.fs_data_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      fs_read: {
        label: 'Data Read',
        metrics: [
          {
            ...storageMetrics.fs_read,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      fs_write: {
        label: 'Data Write',
        metrics: [
          {
            ...storageMetrics.fs_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      get_data_rate: {
        label: 'GET',
        metrics: [
          {
            ...storageMetrics.get_data_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      put_data_rate: {
        label: 'PUT',
        metrics: [
          {
            ...storageMetrics.put_data_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
    },
    protocol: {
      nfs: {
        label: 'NFS',
        metrics: [
          {
            ...storageMetrics.nfs_ops_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_nfs: {
        label: 'NFS Total Ops',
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
          {
            ...storageMetrics.nfs_other_ops_rate,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs_data: {
        label: 'NFS Sum Data',
        metrics: [
          {
            ...storageMetrics.nfs_data_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_nfs_data: {
        label: 'NFS Total Data',
        metrics: [
          {
            ...storageMetrics.nfs_read,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.nfs_write,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs_read_ops: {
        label: 'NFS Read Ops',
        metrics: [
          {
            ...storageMetrics.nfs_read_ops,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nfs_write_ops: {
        label: 'NFS Write Ops',
        metrics: [
          {
            ...storageMetrics.nfs_write_ops,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nfs_other_ops_rate: {
        label: 'NFS Other Ops',
        metrics: [
          {
            ...storageMetrics.nfs_other_ops_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      cifs: {
        label: 'CIFS',
        metrics: [
          {
            ...storageMetrics.cifs_ops_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_cifs: {
        label: 'CIFS Total Ops',
        metrics: [
          {
            ...storageMetrics.cifs_read_ops,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.cifs_write_ops,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.cifs_other_ops_rate,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
        ],
      },
      cifs_data: {
        label: 'CIFS Sum Data',
        metrics: [
          {
            ...storageMetrics.cifs_data_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_cifs_data: {
        label: 'CIFS Total Data',
        metrics: [
          {
            ...storageMetrics.cifs_read,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.cifs_write,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
        ],
      },
      cifs_read: {
        label: 'CIFS Read Data',
        metrics: [
          {
            ...storageMetrics.cifs_read,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      cifs_write: {
        label: 'CIFS Data Write',
        metrics: [
          {
            ...storageMetrics.cifs_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      cifs_read_ops: {
        label: 'CIFS Read Ops',
        metrics: [
          {
            ...storageMetrics.cifs_read_ops,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      cifs_write_ops: {
        label: 'CIFS Write Ops',
        metrics: [
          {
            ...storageMetrics.cifs_write_ops,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      cifs_other_ops_rate: {
        label: 'CIFS Other Ops',
        metrics: [
          {
            ...storageMetrics.cifs_other_ops_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nfs4: {
        label: 'NFS4',
        metrics: [
          {
            ...storageMetrics.nfs4_ops_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      smb_read_ops: {
        label: 'SMB OPS Read',
        metrics: [
          {
            ...storageMetrics.smb_read_ops,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      smb_write_ops: {
        label: 'SMB OPS Write',
        metrics: [
          {
            ...storageMetrics.smb_write_ops,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      smb_ops_rate: {
        label: 'SMB OPS Rate',
        metrics: [
          {
            ...storageMetrics.smb_ops_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_smb_ops: {
        label: 'SMB R/W',
        metrics: [
          {
            ...storageMetrics.smb_read_ops,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.smb_write_ops,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb_read_io: {
        label: 'SMB IO Read',
        metrics: [
          {
            ...storageMetrics.smb_read_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      smb_write_io: {
        label: 'SMB IO Write',
        metrics: [
          {
            ...storageMetrics.smb_write_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      smb_read: {
        label: 'SMB Data Read',
        metrics: [
          {
            ...storageMetrics.smb_read,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      smb_write: {
        label: 'SMB Data Write',
        metrics: [
          {
            ...storageMetrics.smb_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      smb_data_rate: {
        label: 'SMB',
        metrics: [
          {
            ...storageMetrics.smb_data_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_smb_data: {
        label: 'SMB R/W',
        metrics: [
          {
            ...storageMetrics.smb_read,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.smb_write,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
        ],
      },
      sum_smb_resp_t: {
        label: 'SMB R/W',
        metrics: [
          {
            ...storageMetrics.smb_resp_t_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.smb_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb_resp_t_r: {
        label: 'SMB Latency Read',
        metrics: [
          {
            ...storageMetrics.smb_resp_t_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb_resp_t_w: {
        label: 'SMB Latency Write',
        metrics: [
          {
            ...storageMetrics.smb_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb_resp_t: {
        label: 'SMB Latency',
        metrics: [
          {
            ...storageMetrics.smb_resp_t,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb1: {
        label: 'SMB1',
        metrics: [
          {
            ...storageMetrics.smb1_ops_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      smb2: {
        label: 'SMB2',
        metrics: [
          {
            ...storageMetrics.smb2_ops_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nfs_read_io: {
        label: 'NFS IO Read',
        metrics: [
          {
            ...storageMetrics.nfs_read_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nfs_write_io: {
        label: 'NFS IO Write',
        metrics: [
          {
            ...storageMetrics.nfs_write_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nfs_read: {
        label: 'NFS Read Data',
        metrics: [
          {
            ...storageMetrics.nfs_read,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nfs_write: {
        label: 'NFS Write Data',
        metrics: [
          {
            ...storageMetrics.nfs_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_nfs_resp_t: {
        label: 'NFS R/W',
        metrics: [
          {
            ...storageMetrics.nfs_resp_t_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.nfs_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs_resp_t: {
        label: 'NFS Total Latency',
        metrics: [
          {
            ...storageMetrics.nfs_resp_t,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs_resp_t_r: {
        label: 'NFS Read Latency',
        metrics: [
          {
            ...storageMetrics.nfs_resp_t_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs_resp_t_w: {
        label: 'NFS Write Latency',
        metrics: [
          {
            ...storageMetrics.nfs_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      cifs_resp_t: {
        label: 'CIFS Total Latency',
        metrics: [
          {
            ...storageMetrics.cifs_resp_t,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      cifs_resp_t_r: {
        label: 'CIFS Read Latency',
        metrics: [
          {
            ...storageMetrics.cifs_resp_t_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      cifs_resp_t_w: {
        label: 'CIFS Write Latency',
        metrics: [
          {
            ...storageMetrics.cifs_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      fs_data_rate: {
        label: 'FS Sum Data',
        metrics: [
          {
            ...storageMetrics.fs_data_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_fs_data: {
        label: 'FS Total Data',
        metrics: [
          {
            ...storageMetrics.fs_read,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.fs_write,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
        ],
      },
      fs_read: {
        label: 'FS Read Data',
        metrics: [
          {
            ...storageMetrics.fs_read,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      fs_write: {
        label: 'FS Write Data',
        metrics: [
          {
            ...storageMetrics.fs_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_s3_ops: {
        label: 'S3 R/W',
        metrics: [
          {
            ...storageMetrics.s3_read_ops,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.s3_write_ops,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
        ],
      },
      s3_read_ops: {
        label: 'S3 OPS Read',
        metrics: [
          {
            ...storageMetrics.s3_read_ops,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      s3_write_ops: {
        label: 'S3 OPS Read',
        metrics: [
          {
            ...storageMetrics.s3_write_ops,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_s3_resp_t: {
        label: 'S3 R/W',
        metrics: [
          {
            ...storageMetrics.s3_resp_t_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.s3_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      s3_resp_t: {
        label: 'S3 Total Latency',
        metrics: [
          {
            ...storageMetrics.s3_resp_t,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      s3_resp_t_r: {
        label: 'S3 Read Latency',
        metrics: [
          {
            ...storageMetrics.s3_resp_t_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      s3_resp_t_w: {
        label: 'S3 Write Latency',
        metrics: [
          {
            ...storageMetrics.s3_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    resp_t: {
      total: {
        label: 'Average',
        metrics: [
          {
            ...storageMetrics.resp_t,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      // KZ: don't use it anymore
      //sum_resp_t: {
      //  label: 'Total',
      //  metrics: [
      //    {
      //      ...this.metrics.resp_t_r,
      //      type: CHART_TYPE.line,
      //      aggregate: METRIC_AGGREGATE.wavg,
      //      stacked: false,
      //      order: 0,
      //    },
      //    {
      //      ...this.metrics.resp_t_w,
      //      type: CHART_TYPE.line,
      //      aggregate: METRIC_AGGREGATE.wavg,
      //      stacked: false,
      //      order: 1,
      //    },
      //  ],
      //},
      read: {
        label: 'Read',
        metrics: [
          {
            ...storageMetrics.resp_t_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      write: {
        label: 'Write',
        metrics: [
          {
            ...storageMetrics.resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      total_b: {
        label: 'Average Back-end',
        metrics: [
          {
            ...storageMetrics.resp_t_b,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      read_b: {
        label: 'Read Back-end',
        metrics: [
          {
            ...storageMetrics.resp_t_r_b,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      write_b: {
        label: 'Write Back-end',
        metrics: [
          {
            ...storageMetrics.resp_t_w_b,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      mds: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.resp_t_reply,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.resp_t_jflush,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 1,
          },
        ],
      },
      server: {
        label: 'File',
        metrics: [
          {
            ...storageMetrics.resp_t_open,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.resp_t_rename,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 1,
          },
          {
            ...storageMetrics.resp_t_create,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 2,
          },
          {
            ...storageMetrics.resp_t_mknode,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 3,
          },
          {
            ...storageMetrics.resp_t_gflock,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 4,
          },
          {
            ...storageMetrics.resp_t_getattr,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 5,
          },
          {
            ...storageMetrics.resp_t_sattr,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 6,
          },
        ],
      },
      dir: {
        label: 'Directory',
        metrics: [
          {
            ...storageMetrics.resp_t_mkdir,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.resp_t_readdir,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 1,
          },
          {
            ...storageMetrics.resp_t_rmdir,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 2,
          }
        ],
      },
      resp_t_rw: {
        label: 'Mod', //read-modify-write
        metrics: [
          {
            ...storageMetrics.resp_t_rw,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      resp_t_r: {
        label: 'Read',
        metrics: [
          {
            ...storageMetrics.resp_t_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      resp_t_w: {
        label: 'Write',
        metrics: [
          {
            ...storageMetrics.resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      resp_t_r_b: {
        label: 'Read Back-end',
        metrics: [
          {
            ...storageMetrics.resp_t_r_b,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      resp_t_w_b: {
        label: 'Write Back-end',
        metrics: [
          {
            ...storageMetrics.resp_t_w_b,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      resp_t_prep_r: {
        label: 'Prep read',
        metrics: [
          {
            ...storageMetrics.resp_t_prep_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      resp_t_prep_w: {
        label: 'Prep write',
        metrics: [
          {
            ...storageMetrics.resp_t_prep_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      resp_t_prep_rw: {
        label: 'Prep',
        metrics: [
          {
            ...storageMetrics.resp_t_prep_rw,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      resp_t_proc_r: {
        label: 'Proc read',
        metrics: [
          {
            ...storageMetrics.resp_t_proc_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      resp_t_proc_w: {
        label: 'Proc write',
        metrics: [
          {
            ...storageMetrics.resp_t_proc_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      resp_t_proc_rw: {
        label: 'Proc',
        metrics: [
          {
            ...storageMetrics.resp_t_proc_rw,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      port_resp_t_w: {
        label: 'Port Write Latency',
        metrics: [
          {
            ...storageMetrics.port_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      port_resp_t_r: {
        label: 'Port Read Latency',
        metrics: [
          {
            ...storageMetrics.port_resp_t_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      port_resp_t: {
        label: 'Port Latency',
        metrics: [
          {
            ...storageMetrics.port_resp_t,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      disk_resp_t_r: {
        label: 'Disk Read Latency',
        metrics: [
          {
            ...storageMetrics.disk_resp_t_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      disk_resp_t_w: {
        label: 'Disk Write Latency',
        metrics: [
          {
            ...storageMetrics.disk_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      disk_resp_t: {
        label: 'Disk Latency',
        metrics: [
          {
            ...storageMetrics.disk_resp_t,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      metadata_resp_t: {
        label: 'Metadata Latency',
        metrics: [
          {
            ...storageMetrics.metadata_resp_t,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      disk_stripe_resp_t_w: {
        label: 'Disk Stripe Write Latency',
        metrics: [
          {
            ...storageMetrics.disk_stripe_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      local_write: {
        label: 'Local Write',
        metrics: [
          {
            ...storageMetrics.local_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      mirrored_write: {
        label: 'Mirrored Write',
        metrics: [
          {
            ...storageMetrics.mirrored_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      san_pure: {
        label: 'SAN',
        metrics: [
          {
            ...storageMetrics.san_resp_t_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.san_local_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 1,
          },
          {
            ...storageMetrics.san_mirrored_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 2,
          },
        ],
      },
      service_pure: {
        label: 'Service',
        metrics: [
          {
            ...storageMetrics.service_resp_t_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.service_local_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 1,
          },
          {
            ...storageMetrics.service_mirrored_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 2,
          },
        ],
      },
      queue_pure: {
        label: 'Queue',
        metrics: [
          {
            ...storageMetrics.queue_resp_t_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.queue_local_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 1,
          },
          {
            ...storageMetrics.queue_mirrored_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 2,
          },
        ],
      },
      san_resp_t_r: {
        label: 'SAN Read',
        metrics: [
          {
            ...storageMetrics.san_resp_t_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      san_local_resp_t_w: {
        label: 'SAN Local Write',
        metrics: [
          {
            ...storageMetrics.san_local_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      san_mirrored_resp_t_w: {
        label: 'SAN Mirrored Write',
        metrics: [
          {
            ...storageMetrics.san_mirrored_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      service_resp_t_r: {
        label: 'Service Read',
        metrics: [
          {
            ...storageMetrics.service_resp_t_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      service_local_resp_t_w: {
        label: 'Service Local Write',
        metrics: [
          {
            ...storageMetrics.service_local_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      service_mirrored_resp_t_w: {
        label: 'Service Mirrored Write',
        metrics: [
          {
            ...storageMetrics.service_mirrored_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      queue_resp_t_r: {
        label: 'Queue Read',
        metrics: [
          {
            ...storageMetrics.queue_resp_t_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      queue_local_resp_t_w: {
        label: 'Queue Local Write',
        metrics: [
          {
            ...storageMetrics.queue_local_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      queue_mirrored_resp_t_w: {
        label: 'Queue Mirrored Write',
        metrics: [
          {
            ...storageMetrics.queue_mirrored_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      san_resp_t_w: {
        label: 'SAN Write',
        metrics: [
          {
            ...storageMetrics.san_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      service_resp_t_w: {
        label: 'Service Write',
        metrics: [
          {
            ...storageMetrics.service_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      queue_resp_t_w: {
        label: 'Queue Write',
        metrics: [
          {
            ...storageMetrics.queue_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      acknowledge_time: {
        label: 'Acknowledge Time',
        metrics: [
          {
            ...storageMetrics.acknowledge_time,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      initiator: {
        label: 'Initiator Average',
        metrics: [
          {
            ...storageMetrics.initiator_resp_t,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      ops_total: {
        label: 'OPS Average',
        metrics: [
          {
            ...storageMetrics.ops_resp_t,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      ops_read: {
        label: 'OPS Read',
        metrics: [
          {
            ...storageMetrics.ops_resp_t_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      ops_write: {
        label: 'OPS Write',
        metrics: [
          {
            ...storageMetrics.ops_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs41_total: {
        label: 'NFSv4.1 Average',
        metrics: [
          {
            ...storageMetrics.nfs41_resp_t,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs41_read: {
        label: 'NFSv4.1 Read',
        metrics: [
          {
            ...storageMetrics.nfs41_resp_t_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs41_write: {
        label: 'NFSv4.1 Write',
        metrics: [
          {
            ...storageMetrics.nfs41_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs3_total: {
        label: 'NFSv3 Average',
        metrics: [
          {
            ...storageMetrics.nfs3_resp_t,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs3_read: {
        label: 'NFSv3 Read',
        metrics: [
          {
            ...storageMetrics.nfs3_resp_t_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs3_write: {
        label: 'NFSv3 Write',
        metrics: [
          {
            ...storageMetrics.nfs3_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb2_total: {
        label: 'SMB2 Average',
        metrics: [
          {
            ...storageMetrics.smb2_resp_t,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb2_read: {
        label: 'SMB2 Read',
        metrics: [
          {
            ...storageMetrics.smb2_resp_t_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb2_write: {
        label: 'SMB2 Write',
        metrics: [
          {
            ...storageMetrics.smb2_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      breakdown: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.resp_t_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.resp_t_commit,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 1,
          },
          {
            ...storageMetrics.resp_t_submit,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 2,
          },
          {
            ...storageMetrics.resp_t_throt,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 3,
          },
        ],
      },
      database: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.resp_t_get,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.resp_t_submit,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 1,
          },
          {
            ...storageMetrics.resp_t_sync,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 2,
          }
        ],
      },
      total_rw: {
        label: 'Latency total',
        metrics: [
          {
            ...storageMetrics.resp_t_r,
            type: CHART_TYPE.line,
            // averaged, not summed - adding latencies over items makes the
            // number grow with the item count instead of describing it
            aggregate: METRIC_AGGREGATE.avg,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.avg,
            stacked: false,
            order: 1,
          },
        ],
      },
      nsd_resp_t_r: {
        label: 'Latency Read',
        metrics: [
          {
            ...storageMetrics.nsd_resp_t_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      nsd_resp_t_w: {
        label: 'Latency Write',
        metrics: [
          {
            ...storageMetrics.nsd_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      nsd_total: {
        label: 'Latency Total',
        metrics: [
          {
            ...storageMetrics.nsd_resp_t_r,
            type: CHART_TYPE.line,
            // averaged like the disk counterpart total_rw - a Total tab draws one
            // line per metric, not one per item
            aggregate: METRIC_AGGREGATE.avg,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.nsd_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.avg,
            stacked: false,
            order: 1,
          },
        ],
      },
      other: {
        label: 'Other',
        metrics: [
          {
            ...storageMetrics.other_resp_t,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      get_resp_t: {
        label: 'GET',
        metrics: [
          {
            ...storageMetrics.get_resp_t,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      post_resp_t: {
        label: 'POST',
        metrics: [
          {
            ...storageMetrics.post_resp_t,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      unknown_resp_t: {
        label: 'Unknown',
        metrics: [
          {
            ...storageMetrics.unknown_resp_t,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      put_resp_t: {
        label: 'PUT',
        metrics: [
          {
            ...storageMetrics.put_resp_t,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      delete_resp_t: {
        label: 'DELETE',
        metrics: [
          {
            ...storageMetrics.delete_resp_t,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      s3_ttfb: {
        label: 'S3 TTFB',
        metrics: [
          {
            ...storageMetrics.s3_ttfb,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      s3_ttfb_ro: {
        label: 'S3 TTFB Read Only',
        metrics: [
          {
            ...storageMetrics.s3_ttfb_ro,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      sum_s3_ttfb: {
        label: 'Average',
        metrics: [
          {
            ...storageMetrics.s3_ttfb,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.avg,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.s3_ttfb_ro,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.avg,
            stacked: false,
            order: 1,
          },
        ],
      }
    },
    capacity: {
      sum_used_quota: {
        label: 'Capacity',
        metrics: [
          {
            ...storageMetrics.capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.quota,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
        ],
      },
      free: {
        label: 'Free',
        metrics: [
          {
            ...storageMetrics.capacity_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      used: {
        label: 'Used',
        metrics: [
          {
            ...storageMetrics.capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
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
      logical_capacity_total_aggregated: {
        label: 'Logical Aggregated',
        metrics: [
          {
            ...storageMetrics.logical_capacity_total,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      logical_capacity_free: {
        label: 'Logical Free',
        metrics: [
          {
            ...storageMetrics.logical_capacity_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      logical_capacity_used: {
        label: 'Logical Used',
        metrics: [
          {
            ...storageMetrics.logical_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      logical_capacity_used_percent: {
        label: 'Logical Used %',
        metrics: [
          {
            ...storageMetrics.logical_capacity_used_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      user_used_percent: {
        label: 'User Used %',
        metrics: [
          {
            ...storageMetrics.user_capacity_used_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      spare_used_percent: {
        label: 'Used Spare %',
        metrics: [
          {
            ...storageMetrics.spare_capacity_used_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      sum_capacity_used: {
        label: 'Used Total',
        metrics: [
          {
            ...storageMetrics.sum_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_capacity_used_percent: {
        label: 'Used Total %',
        metrics: [
          {
            ...storageMetrics.sum_capacity_used_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      user_capacity_used: {
        label: 'Used User',
        metrics: [
          {
            ...storageMetrics.user_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      snapshot_capacity_used: {
        label: 'Used Snapshot',
        metrics: [
          {
            ...storageMetrics.snapshot_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      raw_capacity_used: {
        label: 'Used Raw',
        metrics: [
          {
            ...storageMetrics.raw_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      oversubscr: {
        label: 'Oversubscription',
        metrics: [
          {
            ...storageMetrics.capacity_oversubscr,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      used_virtual: {
        label: 'Used Virtual',
        metrics: [
          {
            ...storageMetrics.virtual_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      virtual: {
        label: 'Virtual',
        metrics: [
          {
            ...storageMetrics.virtual_capacity_total,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
            color: Color.palette.brownDark
          },
        ],
      },
      allocated: {
        label: 'Allocated',
        metrics: [
          {
            ...storageMetrics.capacity_allocated,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      user_capacity_allocated: {
        label: 'Allocated User',
        metrics: [
          {
            ...storageMetrics.user_capacity_allocated,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      snapshot_capacity_allocated: {
        label: 'Allocated Snapshot',
        metrics: [
          {
            ...storageMetrics.snapshot_capacity_allocated,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_capacity_used_free: {
        label: 'Capacity',
        metrics: [
          {
            ...storageMetrics.capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.capacity_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          }
        ],
      },
      sum_capacity: {
        label: 'Capacity',
        metrics: [
          {
            ...storageMetrics.capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.capacity_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.capacity_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 2,
            color: Color.palette.black,
          },
        ],
      },
      sum_metadata_capacity: {
        label: 'Metadata Capacity',
        metrics: [
          {
            ...storageMetrics.metadata_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.metadata_capacity_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.metadata_capacity_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 2,
            color: Color.palette.black,
          },
        ],
      },
      sum_capacity_logical: {
        label: 'Logical Capacity',
        metrics: [
          {
            ...storageMetrics.logical_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.logical_capacity_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.logical_capacity_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 2,
            color: Color.palette.black,
          },
        ],
      },
      sum_capacity_logical_child_pool: {
        label: 'Logical Capacity',
        metrics: [
          {
            ...storageMetrics.logical_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.child_pool_capacity_total,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.logical_capacity_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 2,
          },
          {
            ...storageMetrics.logical_capacity_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 3,
            color: Color.palette.black,
          },
        ],
      },
      sum_capacity_logical_swiz_volume: {
        label: 'Logical Capacity',
        metrics: [
          {
            ...storageMetrics.logical_capacity_used_before_reduction,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.logical_capacity_real,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.thin_saving_capacity,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 2,
          },
          {
            ...storageMetrics.logical_capacity_provisioned,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 3,
            color: Color.palette.black,
          },
        ],
      },
      sum_capacity_virtual: {
        label: 'Capacity',
        metrics: [
          {
            ...storageMetrics.capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
            color: Color.palette.red,
          },
          {
            ...storageMetrics.capacity_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
            color: Color.palette.green,
          },
          {
            ...storageMetrics.capacity_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 2,
            color: Color.palette.black,
          },
          {
            ...storageMetrics.virtual_capacity_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 3,
            color: Color.palette.brownDark,
          },
        ],
      },
      sum_capacity_effective: {
        label: 'Effective Capacity',
        metrics: [
          {
            ...storageMetrics.effective_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.effective_capacity_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.effective_capacity_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 2,
            color: Color.palette.black,
          },
        ],
      },
      sum_capacity_swiz_volume: {
        label: 'Capacity',
        metrics: [
          {
            ...storageMetrics.capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.capacity_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
            label: 'Total Savings'
          },
          {
            ...storageMetrics.capacity_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 2,
            color: Color.palette.black,
            label: 'Total Provisioned'
          },
        ],
      },
      sum_capacity_volume: {
        label: 'Capacity',
        metrics: [
          {
            ...storageMetrics.capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.capacity_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.capacity_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 2,
            color: Color.palette.black,
          },
        ],
      },
      effective_used: {
        label: 'Effective Used',
        metrics: [
          {
            ...storageMetrics.effective_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      effective_used_percent: {
        label: 'Effective Used %',
        metrics: [
          {
            ...storageMetrics.effective_capacity_used_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      formatted_capacity_total: {
        label: 'Formatted',
        metrics: [
          {
            ...storageMetrics.format_replication_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
            color: Color.palette.blue,
          },
          {
            ...storageMetrics.format_snapshot_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
            color: Color.palette.orange,
          },
          {
            ...storageMetrics.format_data_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 2,
            color: Color.palette.red,
          },
          {
            ...storageMetrics.format_raid_capacity_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 3,
            color: Color.palette.green,
          },
          {
            ...storageMetrics.format_raid_capacity_used,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 4,
            color: Color.palette.redDark,
          },
          {
            ...storageMetrics.format_raid_capacity_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 5,
            color: Color.palette.black,
          },
        ],
      },
      formatted_capacity_virtual_pool: {
        label: 'Formatted',
        metrics: [
          {
            ...storageMetrics.format_replication_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
            color: Color.palette.blue,
          },
          {
            ...storageMetrics.format_snapshot_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
            color: Color.palette.orange,
          },
          {
            ...storageMetrics.format_data_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 2,
            color: Color.palette.red,
          },
          {
            ...storageMetrics.format_child_pool_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 3,
            color: Color.palette.greenDark,
          },
          {
            ...storageMetrics.format_raid_capacity_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 4,
            color: Color.palette.green,
          },
          {
            ...storageMetrics.virtual_capacity_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 5,
            color: Color.palette.brownDark,
            label: 'Virtual',
          },
          {
            ...storageMetrics.format_raid_capacity_used,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 6,
            color: Color.palette.redDark,
          },
          {
            ...storageMetrics.format_raid_capacity_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 7,
            color: Color.palette.black,
          },
        ],
      },
      formatted_capacity_virtual: {
        label: 'Formatted',
        metrics: [
          {
            ...storageMetrics.format_replication_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
            color: Color.palette.blue,
          },
          {
            ...storageMetrics.format_snapshot_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
            color: Color.palette.orange,
          },
          {
            ...storageMetrics.format_data_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 2,
            color: Color.palette.red,
          },
          {
            ...storageMetrics.format_raid_capacity_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 3,
            color: Color.palette.green,
          },
          {
            ...storageMetrics.virtual_capacity_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 4,
            color: Color.palette.brownDark,
            label: 'Virtual',
          },
          {
            ...storageMetrics.format_raid_capacity_used,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 5,
            color: Color.palette.redDark,
          },
          {
            ...storageMetrics.format_raid_capacity_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 6,
            color: Color.palette.black,
          },
        ],
      },
      raw_capacity_total: {
        label: 'Raw',
        metrics: [
          {
            ...storageMetrics.raw_replication_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
            color: Color.palette.blue,
          },
          {
            ...storageMetrics.raw_snapshot_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
            color: Color.palette.orange,
          },
          {
            ...storageMetrics.raw_data_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 2,
            color: Color.palette.red,
          },
          {
            ...storageMetrics.raw_raid_capacity_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 3,
            color: Color.palette.green,
          },
          {
            ...storageMetrics.raw_raid_capacity_used,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 4,
            color: Color.palette.redDark,
          },
          {
            ...storageMetrics.raw_raid_capacity_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 5,
            color: Color.palette.black,
          },
        ],
      },
      raw_capacity_total_pool: {
        label: 'Raw',
        metrics: [
          {
            ...storageMetrics.raw_replication_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
            color: Color.palette.blue,
          },
          {
            ...storageMetrics.raw_snapshot_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
            color: Color.palette.orange,
          },
          {
            ...storageMetrics.raw_data_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 2,
            color: Color.palette.red,
          },
          {
            ...storageMetrics.raw_child_pool_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 3,
            color: Color.palette.greenDark,
          },
          {
            ...storageMetrics.raw_raid_capacity_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 4,
            color: Color.palette.green,
          },
          {
            ...storageMetrics.raw_raid_capacity_used,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 5,
            color: Color.palette.redDark,
          },
          {
            ...storageMetrics.raw_raid_capacity_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 6,
            color: Color.palette.black,
          },
        ],
      },
      raw_capacity_total_vspg: {
        label: 'Raw Total',
        metrics: [
          {
            ...storageMetrics.raw_data_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
            color: Color.palette.red,
          },
          {
            ...storageMetrics.spare_capacity_total,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
            color: Color.palette.blue,
          },
          {
            ...storageMetrics.raw_capacity_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 2,
            color: Color.palette.green,
          },
        ],
      },
      OZFScapacity: {
        label: 'Capacity',
        metrics: [
          {
            ...storageMetrics.capacity_used_data,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.capacity_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.snapshot_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 3,
          },
        ],
      },
      disk_size: {
        label: 'Size On Disk',
        metrics: [
          {
            ...storageMetrics.disk_size,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      dedupe_ratio_percent: {
        label: 'Ratio',
        metrics: [
          {
            ...storageMetrics.dedupe_ratio_percent,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      total: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.capacity_total,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      total_compression_factor: {
        label: 'Compression',
        metrics: [
          {
            ...storageMetrics.total_comp_factor,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      compression_saving: {
        label: 'Compression',
        metrics: [
          {
            ...storageMetrics.compression_saving,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      dedupe_saving: {
        label: 'Deduplication',
        metrics: [
          {
            ...storageMetrics.dedupe_saving,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      data_in: {
        label: 'Data In',
        metrics: [
          {
            ...storageMetrics.data_in,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      capacity_data_in: {
        label: 'Data In',
        metrics: [
          {
            ...storageMetrics.capacity_data_in,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      capacity_data_written: {
        label: 'Data Written',
        metrics: [
          {
            ...storageMetrics.capacity_data_written,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      capacity_data_reduction: {
        label: 'Data Reduction',
        metrics: [
          {
            ...storageMetrics.capacity_data_reduction,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      capacity_logical_usage: {
        label: 'Logical Usage',
        metrics: [
          {
            ...storageMetrics.capacity_logical_usage,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      capacity_storage_consumed: {
        label: 'Storage Consumed',
        metrics: [
          {
            ...storageMetrics.capacity_storage_consumed,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      tier0_capacity_total: {
        label: 'Tier 0',
        metrics: [
          {
            ...storageMetrics.tier0_capacity_total,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      tier1_capacity_total: {
        label: 'Tier 1',
        metrics: [
          {
            ...storageMetrics.tier1_capacity_total,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      tier2_capacity_total: {
        label: 'Tier 2',
        metrics: [
          {
            ...storageMetrics.tier2_capacity_total,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_compression_capacity: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.capacity_total,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
            color: Color.palette.red,
            label: 'Total',
          },
          {
            ...storageMetrics.capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 1,
            color: Color.palette.blue,
            label: 'Used',
          },
          {
            ...storageMetrics.reduction_involved_capacity_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 2,
            color: Color.palette.blueLight,
            label: 'Pre-saving',
          },
          {
            ...storageMetrics.capacity_used,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 3,
            color: Color.palette.greenDark,
            label: 'Post-saving',
          },
          {
            ...storageMetrics.virtual_capacity_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 4,
            color: Color.palette.brownDark,
            label: 'Virtual',
          }
        ],
      },
      data_reduction_ratio: {
        label: 'Data Reduction',
        metrics: [
          {
            ...storageMetrics.data_reduction_ratio,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      replication_capacity_total: {
        label: 'Replication',
        metrics: [
          {
            ...storageMetrics.replication_capacity_total,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      system_capacity_free: {
        label: 'System Free',
        metrics: [
          {
            ...storageMetrics.system_capacity_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      system_capacity_used: {
        label: 'System Used',
        metrics: [
          {
            ...storageMetrics.system_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      system_used_percent: {
        label: 'System Used %',
        metrics: [
          {
            ...storageMetrics.system_capacity_used_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      system_capacity_total: {
        label: 'System total',
        metrics: [
          {
            ...storageMetrics.system_capacity_total,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_system_capacity: {
        label: 'System capacity',
        metrics: [
          {
            ...storageMetrics.system_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.system_capacity_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.system_capacity_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 2,
            color: Color.palette.black,
          },
        ],
      },
      sum_user_capacity: {
        label: 'User capacity',
        metrics: [
          {
            ...storageMetrics.user_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.user_capacity_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.user_capacity_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 2,
            color: Color.palette.black,
          },
        ],
      },
      user_capacity_total: {
        label: 'User total',
        metrics: [
          {
            ...storageMetrics.user_capacity_total,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      user_capacity_free: {
        label: 'User Free',
        metrics: [
          {
            ...storageMetrics.user_capacity_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      capacity_ingested: {
        label: 'Ingested',
        metrics: [
          {
            ...storageMetrics.capacity_ingested,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          }
        ]
      },
      compaction_ratio: {
        label: 'Compaction',
        metrics: [
          {
            ...storageMetrics.compaction_ratio,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      compression_ratio: {
        label: 'Compression',
        metrics: [
          {
            ...storageMetrics.compression_ratio,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      sw_compression_ratio: {
        label: 'SW Compression Ratio',
        metrics: [
          {
            ...storageMetrics.sw_compression_ratio,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      hw_compression_ratio: {
        label: 'HW Compression Ratio',
        metrics: [
          {
            ...storageMetrics.hw_compression_ratio,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      hw_compression_saving: {
        label: 'HW Compression Savings',
        metrics: [
          {
            ...storageMetrics.hw_compression_saving,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      sw_compression_saving: {
        label: 'SW Compression Savings',
        metrics: [
          {
            ...storageMetrics.sw_compression_saving,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      dedupe_saving_percent: {
        label: 'Deduplication %',
        metrics: [
          {
            ...storageMetrics.dedupe_saving_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      thin_saving: {
        label: 'Thin Provisioning',
        metrics: [
          {
            ...storageMetrics.thin_saving,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      logical_capacity_provisioned: {
        label: 'Logical Provisioned',
        metrics: [
          {
            ...storageMetrics.logical_capacity_provisioned,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      logical_capacity_overprovisioned: {
        label: 'Logical Overprovisioned',
        metrics: [
          {
            ...storageMetrics.logical_capacity_overprovisioned,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      total_saving: {
        label: 'Total Savings',
        metrics: [
          {
            ...storageMetrics.total_saving,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      capacity_overallocation_percent: {
        label: 'Capacity Overallocation',
        metrics: [
          {
            ...storageMetrics.capacity_overallocation_percent,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      data_reduction_percent: {
        label: 'Data Reduction',
        metrics: [
          {
            ...storageMetrics.data_reduction_percent,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      pre_compression_capacity_used: {
        label: 'Pre-Compression',
        metrics: [
          {
            ...storageMetrics.pre_compression_capacity_used,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      sum_capacity_compellent: {
        label: 'Capacity',
        metrics: [
          {
            ...storageMetrics.capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            color: Color.palette.red,
            order: 0,
          },
          {
            ...storageMetrics.capacity_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            color: Color.palette.green,
            order: 1,
          },
          {
            ...storageMetrics.unused_capacity_total,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            color: Color.palette.blue,
            order: 2,
          },
          {
            ...storageMetrics.spare_capacity_total,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            color: Color.palette.orange,
            order: 3,
          },
          {
            ...storageMetrics.capacity_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 4,
            color: Color.palette.black,
          },
        ],
      },
      sum_capacity_isilon: {
        label: 'Capacity',
        metrics: [
          {
            ...storageMetrics.capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            color: Color.palette.red,
            order: 0,
          },
          {
            ...storageMetrics.capacity_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            color: Color.palette.green,
            order: 1,
          },
          {
            ...storageMetrics.spare_capacity_total,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            color: Color.palette.orange,
            order: 2,
          },
          {
            ...storageMetrics.capacity_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 3,
            color: Color.palette.black,
          },
        ],
      },
      physical_capacity_pureblade: {
        label: 'Physical Capacity',
        metrics: [
          {
            ...storageMetrics.physical_capacity_used,
            aggregate: METRIC_AGGREGATE.sum,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
            color: Color.palette.red
          },
          {
            ...storageMetrics.snapshot_capacity_used,
            aggregate: METRIC_AGGREGATE.sum,
            label: 'Capacity Snapshot Used',
            type: CHART_TYPE.area,
            stacked: true,
            order: 1
          },
          {
            ...storageMetrics.physical_capacity_total,
            aggregate: METRIC_AGGREGATE.sum,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2
          },
        ],
      },
      total_reduction_ratio: {
        label: 'Total Reduction',
        metrics: [
          {
            ...storageMetrics.total_reduction_ratio,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      physical_capacity_used: {
        label: 'Physical Used',
        metrics: [
          {
            ...storageMetrics.physical_capacity_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      effective_ratio: {
        label: 'Effective',
        metrics: [
          {
            ...storageMetrics.efficiency_ratio,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    busy: {
      sum_busy: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.cpu_busy,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.avg,
            stacked: false,
            order: 0,
          },
        ],
      },
      total: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.cpu_busy,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    error: {
      total: {
        label: 'Error',
        metrics: [
          {
            ...storageMetrics.error_rate,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      sum_error: {
        label: 'Error',
        metrics: [
          {
            ...storageMetrics.crc,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.buffer_zero_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 1,
          },
          {
            ...storageMetrics.buffer_zero_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 2,
          },
        ],
      },
      request_error_rate: {
        label: 'Sum',
        metrics: [
          {
            ...storageMetrics.request_error_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      error_code_4xx: {
        label: '4xx',
        metrics: [
          {
            ...storageMetrics.error_code_4xx,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      error_code_5xx: {
        label: '5xx',
        metrics: [
          {
            ...storageMetrics.error_code_5xx,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      sum_error_code: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.error_code_4xx,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.error_code_5xx,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 1,
          },
        ],
      },
    },
    cpu: {
      sys: {
        label: 'System',
        metrics: [
          {
            ...storageMetrics.cpu_system,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      user: {
        label: 'User',
        metrics: [
          {
            ...storageMetrics.cpu_user,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      idle: {
        label: 'Idle',
        metrics: [
          {
            ...storageMetrics.cpu_idle,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      cpu_wait: {
        label: 'Wait',
        metrics: [
          {
            ...storageMetrics.cpu_wait,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      interrupt: {
        label: 'Interrupt',
        metrics: [
          {
            ...storageMetrics.cpu_interrupt,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      nice: {
        label: 'Nice',
        metrics: [
          {
            ...storageMetrics.cpu_nice,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      gpu_util_percent: {
        label: 'GPU Utilization',
        metrics: [
          {
            ...storageMetrics.cpu_gpu_util_percent,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      utilization: {
        label: 'Utilization',
        metrics: [
          {
            ...storageMetrics.utilization,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      cpu_used: {
        label: 'Used %',
        metrics: [
          {
            ...storageMetrics.cpu_used,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      sum_sys: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.cpu_system,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.avg,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.cpu_user,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.avg,
            stacked: true,
            order: 1,
            color: Color.palette.yellow,
          },
          {
            ...storageMetrics.cpu_idle,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.avg,
            stacked: true,
            order: 2,
            color: Color.palette.blue,
          },
        ],
      },
      sum_cpu_system_user: {
        label: 'CPU Total',
        metrics: [
          {
            ...storageMetrics.cpu_system,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.avg,
            stacked: true,
            order: 0,
            color: Color.palette.blue,
          },
          {
            ...storageMetrics.cpu_user,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.avg,
            stacked: true,
            order: 1,
            color: Color.palette.yellow,
          }
        ],
      },
      sum_cpu: {
        label: 'CPU',
        metrics: [
          {
            ...storageMetrics.cpu_system,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
            // test zmena
            color: Color.palette.gray,
          },
          {
            ...storageMetrics.cpu_user,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
            color: Color.palette.yellow,
          },
          {
            ...storageMetrics.cpu_wait,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 2,
            color: Color.palette.blue,
          },
          {
            ...storageMetrics.cpu_other,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 3,
            color: Color.palette.green,
          },
        ],
      },
      compress: {
        label: 'Compress',
        metrics: [
          {
            ...storageMetrics.cpu_compress,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      sum_cpu_truenas: {
        label: 'CPU',
        metrics: [
          {
            ...storageMetrics.cpu_system,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
            // test zmena
            color: Color.palette.red,
          },
          {
            ...storageMetrics.cpu_user,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 1,
            color: Color.palette.blue,
          },
          {
            ...storageMetrics.cpu_nice,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 2,
            color: Color.palette.green,
          },
          {
            ...storageMetrics.cpu_interrupt,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 3,
            color: Color.palette.greenDark,
          },
        ],
      },
      cpu_load_1m: {
        label: 'CPU Load 1m',
        metrics: [
          {
            ...storageMetrics.cpu_load_1m,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      cpu_load_5m: {
        label: 'CPU Load 5m',
        metrics: [
          {
            ...storageMetrics.cpu_load_5m,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      cpu_mfb_load: {
        label: 'CPU MFB Load',
        metrics: [
          {
            ...storageMetrics.cpu_mfb_load,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      cpu_mmb_load: {
        label: 'CPU MMB Load',
        metrics: [
          {
            ...storageMetrics.cpu_mmb_load,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    other: {
      crc: {
        label: 'CRC',
        metrics: [
          {
            ...storageMetrics.crc,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      b2b: {
        label: 'B2B',
        metrics: [
          {
            ...storageMetrics.b2b,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      loss_sig: {
        label: 'Loss Signal',
        metrics: [
          {
            ...storageMetrics.loss_sig,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      loss_sync: {
        label: 'Loss Sync',
        metrics: [
          {
            ...storageMetrics.loss_sync,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      link_fail: {
        label: 'Link Failure',
        metrics: [
          {
            ...storageMetrics.link_fail,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      buffer_error: {
        label: 'Buffer Error',
        metrics: [
          {
            ...storageMetrics.buffer_error,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    cache: {
      data: {
        label: 'Data Access',
        metrics: [
          {
            ...storageMetrics.cache_hit,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.cache_miss,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      data_prefetch: {
        label: 'Prefetch Data Access',
        metrics: [
          {
            ...storageMetrics.cache_prefetch_hit,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.cache_prefetch_miss,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      hit: {
        label: 'Cache hit',
        metrics: [
          {
            ...storageMetrics.cache_hit,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      miss: {
        label: 'Cache miss',
        metrics: [
          {
            ...storageMetrics.cache_miss,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cache_size: {
        label: 'Cache Size',
        metrics: [
          {
            ...storageMetrics.cache_size,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cache_hit_ratio: {
        label: 'Cache Hit Ratio',
        metrics: [
          {
            ...storageMetrics.cache_hit_ratio,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            minY: [100]
          },
        ],
      },
      cache_prefetch_hit: {
        label: 'Cache Prefetch Hit',
        metrics: [
          {
            ...storageMetrics.cache_prefetch_hit,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cache_prefetch_miss: {
        label: 'Cache Prefetch Miss',
        metrics: [
          {
            ...storageMetrics.cache_prefetch_miss,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cache_l2_data: {
        label: 'L2 Cache Data',
        metrics: [
          {
            ...storageMetrics.cache_l2_read,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.cache_l2_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cache_l2_read: {
        label: 'L2 Cache Read',
        metrics: [
          {
            ...storageMetrics.cache_l2_read,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cache_l2_write: {
        label: 'L2 Cache Write',
        metrics: [
          {
            ...storageMetrics.cache_l2_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cache_l2_size: {
        label: 'L2 Cache Size',
        metrics: [
          {
            ...storageMetrics.cache_l2_size,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      keystone_hit: {
        label: 'Keystone hit',
        metrics: [
          {
            ...storageMetrics.cache_hit_k,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      keystone_miss: {
        label: 'Keystone miss',
        metrics: [
          {
            ...storageMetrics.cache_miss_k,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      read_hit: {
        label: 'Read Hit',
        metrics: [
          {
            ...storageMetrics.r_cache_hit,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      write_hit: {
        label: 'Write Hit',
        metrics: [
          {
            ...storageMetrics.w_cache_hit,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cache_usage_total: {
        label: 'Cache Usage',
        metrics: [
          {
            ...storageMetrics.cache_usage,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      read_usage: {
        label: 'Read Usage',
        metrics: [
          {
            ...storageMetrics.r_cache_usage,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      write_usage: {
        label: 'Write Usage',
        metrics: [
          {
            ...storageMetrics.w_cache_usage,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      cfc_dirty: {
        label: 'CFC Dirty',
        metrics: [
          {
            ...storageMetrics.cfc_dirty,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      del_ack: {
        label: 'Del Ack',
        metrics: [
          {
            ...storageMetrics.del_ack,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      read_hit_io: {
        label: 'Read Hit IO',
        metrics: [
          {
            ...storageMetrics.r_cache_hit_io,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      write_hit_io: {
        label: 'Write Hit IO',
        metrics: [
          {
            ...storageMetrics.w_cache_hit_io,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      write_pending: {
        label: 'Write Pending',
        metrics: [
          {
            ...storageMetrics.write_pending_percent,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      cache_usage: {
        label: 'Cache Usage',
        metrics: [
          {
            ...storageMetrics.cache_usage_percent,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      r_cache_usage_percent: {
        label: 'Cache Read Usage',
        metrics: [
          {
            ...storageMetrics.r_cache_usage_percent,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      w_cache_usage_percent: {
        label: 'Cache Write Usage',
        metrics: [
          {
            ...storageMetrics.w_cache_usage_percent,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      r_cache_miss_sec: {
        label: ' Block Cache Read Misses',
        metrics: [
          {
            ...storageMetrics.r_cache_miss_sec,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      w_cache_miss_sec: {
        label: ' Block Write Read Misses',
        metrics: [
          {
            ...storageMetrics.w_cache_miss_sec,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      r_cache_hit_sec: {
        label: 'Block Cache Read Hits',
        metrics: [
          {
            ...storageMetrics.r_cache_hit_sec,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      cache_dirty: {
        label: 'Block Cache Dirty Data',
        metrics: [
          {
            ...storageMetrics.cache_dirty,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      w_cache_hit_sec: {
        label: 'Block Cache Write Hits',
        metrics: [
          {
            ...storageMetrics.w_cache_hit_sec,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    rebalance: {
      rebalance_rate: {
        label: 'Rebalance Rate',
        metrics: [
          {
            ...storageMetrics.rebalance_rate,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      rebalance_pending: {
        label: 'Rebalance Pending Capacity',
        metrics: [
          {
            ...storageMetrics.rebalance_pending,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      balance_scanned: {
        label: 'Balance Scanned',
        metrics: [
          {
            ...storageMetrics.balance_scanned,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      balanced: {
        label: 'Balanced',
        metrics: [
          {
            ...storageMetrics.balanced,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
    },
    rebuild: {
      rebuild_rate: {
        label: 'Rebuild Rate',
        metrics: [
          {
            ...storageMetrics.rebuild_rate,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      rebuild_pending: {
        label: 'Rebuild Pending Capacity',
        metrics: [
          {
            ...storageMetrics.rebuild_pending,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      rebuild_queue: {
        label: 'Rebuild Queue',
        metrics: [
          {
            ...storageMetrics.rebuild_queue,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      rebuild_writes_total: {
        label: 'Rebuild Writes Total',
        metrics: [
          {
            ...storageMetrics.rebuild_writes_total,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      rebuild_writes_in: {
        label: 'Rebuild Writes In',
        metrics: [
          {
            ...storageMetrics.rebuild_writes_in,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      rebuild_writes_out: {
        label: 'Rebuild Writes Out',
        metrics: [
          {
            ...storageMetrics.rebuild_writes_out,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      rebuild_deletes_total: {
        label: 'Rebuild Deletes Total',
        metrics: [
          {
            ...storageMetrics.rebuild_deletes_total,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      rebuild_deletes_in: {
        label: 'Rebuild Deletes In',
        metrics: [
          {
            ...storageMetrics.rebuild_deletes_in,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      rebuild_deletes_out: {
        label: 'Rebuild Deletes Out',
        metrics: [
          {
            ...storageMetrics.rebuild_deletes_out,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      rebuild_bytes_total: {
        label: 'Rebuild Bytes Total',
        metrics: [
          {
            ...storageMetrics.rebuild_bytes_total,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      rebuild_bytes_in: {
        label: 'Rebuild Bytes In',
        metrics: [
          {
            ...storageMetrics.rebuild_bytes_in,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      rebuild_bytes_out: {
        label: 'Rebuild Bytes Out',
        metrics: [
          {
            ...storageMetrics.rebuild_bytes_out,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      rebuild_scanned: {
        label: 'Rebuild Scanned',
        metrics: [
          {
            ...storageMetrics.rebuild_scanned,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      rebuild: {
        label: 'Rebuilt',
        metrics: [
          {
            ...storageMetrics.rebuild,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      repair_scanned: {
        label: 'Repair Scanned',
        metrics: [
          {
            ...storageMetrics.repair_scanned,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      repaired: {
        label: 'Repaired',
        metrics: [
          {
            ...storageMetrics.repaired,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      purge_scanned: {
        label: 'Purge Scanned',
        metrics: [
          {
            ...storageMetrics.purge_scanned,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
    },
    replication: {
      sum_repl: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.read_replication,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.write_replication,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
        ],
      },
      aggregated: {
        label: 'Aggregated',
        metrics: [
          {
            ...storageMetrics.read_replication,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.write_replication,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
        ],
      },
      read_repl: {
        label: 'Read Replication',
        metrics: [
          {
            ...storageMetrics.read_replication,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
        ],
      },
      write_repl: {
        label: 'Write Replication',
        metrics: [
          {
            ...storageMetrics.write_replication,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
        ],
      },
      replication_in: {
        label: 'Data In',
        metrics: [
          {
            ...storageMetrics.replication_in,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
        ],
      },
      replication_out: {
        label: 'Data Out',
        metrics: [
          {
            ...storageMetrics.replication_out,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
        ],
      },
      replication_total: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.replication_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
        ],
      },
      total: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.replication_in,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.replication_out,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
        ],
      },
      stream_repl_rate: {
        label: 'Stream',
        metrics: [
          {
            ...storageMetrics.stream_read_replication,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.stream_write_replication,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
        ],
      },
      replication_lag: {
        label: 'Lag',
        metrics: [
          {
            ...storageMetrics.replication_lag,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      replication_out_io: {
        label: 'IO Out',
        metrics: [
          {
            ...storageMetrics.replication_out_io,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
        ],
      },
      replication_cycle_time: {
        label: 'Cycle Time',
        metrics: [
          {
            ...storageMetrics.replication_cycle_time,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      replication_resp_t: {
        label: 'Replication Latency',
        metrics: [
          {
            ...storageMetrics.replication_resp_t,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      replication_pending: {
        label: 'Write Pending',
        metrics: [
          {
            ...storageMetrics.replication_pending,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    housekeep: {
      // housekeep_status: {
      //   label: 'Status',
      //   metrics: [
      //     {
      //       ...this.metrics.housekeep_status,
      //       type: CHART_TYPE.area,
      //       aggregate: METRIC_AGGREGATE.items,
      //       stacked: true,
      //       order: 0,
      //     },
      //   ],
      // },
      housekeep_pend_data: {
        label: 'Pending Data',
        metrics: [
          {
            ...storageMetrics.housekeep_pend_data,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
    },
    job: {
      copy_job_read: {
        label: 'Read Copy Job',
        metrics: [
          {
            ...storageMetrics.copy_job_read,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      copy_job_write: {
        label: 'Write Copy Job',
        metrics: [
          {
            ...storageMetrics.copy_job_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      data_job_read: {
        label: 'Read Data Job',
        metrics: [
          {
            ...storageMetrics.data_job_read,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      data_job_write: {
        label: 'Write Data Job',
        metrics: [
          {
            ...storageMetrics.data_job_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      stream_job_rate: {
        label: 'Stream Job Rate',
        metrics: [
          {
            ...storageMetrics.stream_job_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      logical_copy_job_read: {
        label: 'Logical Copy Read',
        metrics: [
          {
            ...storageMetrics.logical_copy_job_read,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      logical_copy_job_write: {
        label: 'Logical Copy Write',
        metrics: [
          {
            ...storageMetrics.logical_copy_job_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      logical_data_job_read: {
        label: 'Logical Data Read',
        metrics: [
          {
            ...storageMetrics.logical_data_job_read,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      logical_data_job_write: {
        label: 'Logical Data Write',
        metrics: [
          {
            ...storageMetrics.logical_data_job_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
    },
    network: {
      sum_network: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.network_tx,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.network_rx,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 1,
          },
        ],
      },
      network_rate: {
        label: 'Sum',
        metrics: [
          {
            ...storageMetrics.network_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      network_rx: {
        label: 'In',
        metrics: [
          {
            ...storageMetrics.network_rx,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      network_tx: {
        label: 'Out',
        metrics: [
          {
            ...storageMetrics.network_tx,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_network_b: {
        label: 'Total BE',
        metrics: [
          {
            ...storageMetrics.network_tx_b,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.network_rx_b,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 1,
          },
        ],
      },
      network_rate_b: {
        label: 'Sum BE',
        metrics: [
          {
            ...storageMetrics.network_rate_b,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      network_rx_b: {
        label: 'In BE',
        metrics: [
          {
            ...storageMetrics.network_rx_b,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      network_tx_b: {
        label: 'Out BE',
        metrics: [
          {
            ...storageMetrics.network_tx_b,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      packet_rate: {
        label: 'Packet Rate',
        metrics: [
          {
            ...storageMetrics.packet_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      read_packet: {
        label: 'Packet Read',
        metrics: [
          {
            ...storageMetrics.read_packet,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      write_packet: {
        label: 'Packet Write',
        metrics: [
          {
            ...storageMetrics.write_packet,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      read_error: {
        label: 'Error Read',
        metrics: [
          {
            ...storageMetrics.read_error,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      write_error: {
        label: 'Error Write',
        metrics: [
          {
            ...storageMetrics.write_error,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      error_rate: {
        label: 'Error Rate',
        metrics: [
          {
            ...storageMetrics.error_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      read_drop: {
        label: 'Drop Read',
        metrics: [
          {
            ...storageMetrics.read_drop,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      write_drop: {
        label: 'Drop Write',
        metrics: [
          {
            ...storageMetrics.write_drop,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      drop_rate: {
        label: 'Drop Rate',
        metrics: [
          {
            ...storageMetrics.drop_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      tcp_timeouts: {
        label: 'TCP Timeouts',
        metrics: [
          {
            ...storageMetrics.tcp_timeouts,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      error_packet_rx: {
        label: 'Rx',
        metrics: [
          {
            ...storageMetrics.error_packet_rx,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      error_packet_tx: {
        label: 'Tx',
        metrics: [
          {
            ...storageMetrics.error_packet_tx,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      error_packet_rate: {
        label: 'Sum',
        metrics: [
          {
            ...storageMetrics.error_packet_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      sum_packet_error: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.error_packet_rx,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.error_packet_tx,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 1,
          },
        ],
      },
      sum_error: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.read_error,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.write_error,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 1,
          },
        ],
      },
    },
    net: {
      sum_net: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.read_net,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.write_net,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 1,
          },
        ],
      },
      total: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.net_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      read: {
        label: 'Read',
        metrics: [
          {
            ...storageMetrics.read_net,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      write: {
        label: 'Write',
        metrics: [
          {
            ...storageMetrics.write_net,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
    },
    memory: {
      overview: {
        label: "Memory Aggregated",
        metrics: [
          {
            ...storageMetrics.memory_reserved,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.memory_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.memory_buffer,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 2,
          },
          {
            ...storageMetrics.memory_cached,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 3,
          },
          {
            ...storageMetrics.memory_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 4,
          }
        ]
      },
      gpu_aggregated: {
        label: "Memory GPU Aggregated",
        metrics: [
          {
            ...storageMetrics.memory_gpu_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.memory_gpu_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.memory_gpu_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 2,
          }
        ]
      },
      gpu_util_percent: {
        label: 'Memory GPU Percent',
        metrics: [
          {
            ...storageMetrics.memory_gpu_util_percent,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      util_percent: {
        label: "Memory Percent",
        metrics: [
          {
            ...storageMetrics.memory_util_percent,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          }
        ]
      },
      sum_memory: {
        label: 'Memory',
        metrics: [
          {
            ...storageMetrics.memory_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.memory_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
        ],
      },
      sum_memory_truenas: {
        label: 'Memory',
        metrics: [
          {
            ...storageMetrics.memory_wired,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.memory_active,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.memory_inactive,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 2,
          },
          {
            ...storageMetrics.memory_cache,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 3,
          },
          {
            ...storageMetrics.memory_laundry,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 4,
          },
          {
            ...storageMetrics.memory_other,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 5,
          },
          {
            ...storageMetrics.memory_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 6,
          },
          {
            ...storageMetrics.memory_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 7,
          },
        ],
      },
      aggregated: {
        label: 'Aggregated',
        metrics: [
          {
            ...storageMetrics.memory_total,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      free: {
        label: 'Free',
        metrics: [
          {
            ...storageMetrics.memory_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      used: {
        label: 'Used',
        metrics: [
          {
            ...storageMetrics.memory_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      memory: {
        label: 'Used percent',
        metrics: [
          {
            ...storageMetrics.memory_used_percent,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
            minY: [100]
          },
        ],
      },
      system_memory: {
        label: 'System Memory',
        metrics: [
          {
            ...storageMetrics.system_memory_used,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      onheap_memory: {
        label: 'On-heap Memory',
        metrics: [
          {
            ...storageMetrics.onheap_memory_used,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      offheap_memory: {
        label: 'Off-heap Memory',
        metrics: [
          {
            ...storageMetrics.offheap_memory_used,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      sum_nvram_memory: {
        label: 'NVRAM Memory',
        metrics: [
          {
            ...storageMetrics.nvram_memory_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.nvram_memory_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
        ],
      },
      nvram_memory_total: {
        label: 'NVRAM Total',
        metrics: [
          {
            ...storageMetrics.nvram_memory_total,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nvram_memory_free: {
        label: 'NVRAM Free',
        metrics: [
          {
            ...storageMetrics.nvram_memory_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      nvram_memory_used: {
        label: 'NVRAM Used',
        metrics: [
          {
            ...storageMetrics.nvram_memory_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
    },
    bound: {
      sum_bound_pre_comp: {
        label: 'Pre-comp',
        metrics: [
          {
            ...storageMetrics.outbound_pre_comp,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.inbound_pre_comp,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 1,
          },
        ],
      },
      sum_bound_net: {
        label: 'Network',
        metrics: [
          {
            ...storageMetrics.outbound_net,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.inbound_net,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 1,
          },
        ],
      },
    },
    os: {
      os_total: {
        label: 'OS Total',
        metrics: [
          {
            ...storageMetrics.os_total,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      os_r: {
        label: 'OS Read',
        metrics: [
          {
            ...storageMetrics.os_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      os_w: {
        label: 'OS Write',
        metrics: [
          {
            ...storageMetrics.os_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    temperature: {
      temperature: {
        label: 'Temperature',
        metrics: [
          {
            ...storageMetrics.temperature,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    queue: {
      queue_length: {
        label: 'Queue Length',
        metrics: [
          {
            ...storageMetrics.queue_length,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    object: {
      total: {
        label: 'Count',
        metrics: [
          {
            ...storageMetrics.object_total,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          }
        ]
      },
      created: {
        label: 'Created',
        metrics: [
          {
            ...storageMetrics.object_created,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          }
        ]
      },
      deleted: {
        label: 'Deleted',
        metrics: [
          {
            ...storageMetrics.object_deleted,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          }
        ]
      },
    },
    quota: {
      soft_quota: {
        label: 'Soft Quota',
        metrics: [
          {
            ...storageMetrics.soft_quota,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      hard_quota: {
        label: 'Hard Quota',
        metrics: [
          {
            ...storageMetrics.hard_quota,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    delta: {
      delta_size: {
        label: 'Delta Size',
        metrics: [
          {
            ...storageMetrics.delta_size,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          }
        ]
      },
    },
    size: {
      size: {
        label: 'Size',
        metrics: [
          {
            ...storageMetrics.size,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          }
        ]
      },
    },
    pprc: {
      pprc_io_rate: {
        label: 'PPRC IO Total',
        metrics: [
          {
            ...storageMetrics.pprc_io_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      pprc_read_io: {
        label: 'PPRC IO Read',
        metrics: [
          {
            ...storageMetrics.pprc_read_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      pprc_write_io: {
        label: 'PPRC IO Write',
        metrics: [
          {
            ...storageMetrics.pprc_write_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      pprc_data_rate: {
        label: 'PPRC Data Total',
        metrics: [
          {
            ...storageMetrics.pprc_data_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      pprc_data_read: {
        label: 'PPRC Data Read',
        metrics: [
          {
            ...storageMetrics.pprc_data_read,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      pprc_data_write: {
        label: 'PPRC Data Write',
        metrics: [
          {
            ...storageMetrics.pprc_data_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      pprc_resp_t: {
        label: 'PPRC Latency Total',
        metrics: [
          {
            ...storageMetrics.pprc_resp_t,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      pprc_resp_t_r: {
        label: 'PPRC Latency Read',
        metrics: [
          {
            ...storageMetrics.pprc_resp_t_r,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      pprc_resp_t_w: {
        label: 'PPRC Latency Write',
        metrics: [
          {
            ...storageMetrics.pprc_resp_t_w,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
    },
    sfp: {
      sfp_power_tx: {
        label: 'SFP Power Tx',
        metrics: [
          {
            ...storageMetrics.sfp_power_tx,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      sfp_power_rx: {
        label: 'SFP Power Rx',
        metrics: [
          {
            ...storageMetrics.sfp_power_rx,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      }
    },
    pg: {
      pgoup: {
        label: 'Placement groups',
        metrics: [
          {
            ...storageMetrics.pgroup,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          }
        ]
      },
      sum: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.pg_active,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.pg_unclean,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.pg_inactive,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 2,
          }
        ],
      },
      num: {
        label: 'Placement group',
        metrics: [
          {
            ...storageMetrics.numpg,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          }
        ]
      },
    },
    disk: {
      disk_queue: {
        label: 'Queue',
        metrics: [
          {
            ...storageMetrics.disk_queue,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      disk_busy: {
        label: 'Busy',
        metrics: [
          {
            ...storageMetrics.disk_busy,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      disk_data_rate: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.disk_data_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },

      disk_read: {
        label: 'Read',
        metrics: [
          {
            ...storageMetrics.disk_read,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
      disk_write: {
        label: 'Write',
        metrics: [
          {
            ...storageMetrics.disk_write,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },

      disk_read_io: {
        label: 'IO Read',
        metrics: [
          {
            ...storageMetrics.disk_read_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },

      disk_write_io: {
        label: 'IO Write',
        metrics: [
          {
            ...storageMetrics.disk_write_io,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },

      disk_io_rate: {
        label: 'IO Total',
        metrics: [
          {
            ...storageMetrics.disk_io_rate,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
        ],
      },

      // read + write summed over all items as two lines - the 'Total' counterpart
      // of disk_data_rate / disk_io_rate, which draw one stacked area per item
      sum_disk_data: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.disk_read,
            label: 'Disk Read',
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.disk_write,
            label: 'Disk Write',
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 1,
          },
        ],
      },
      sum_disk_io: {
        label: 'IO Total',
        metrics: [
          {
            ...storageMetrics.disk_read_io,
            label: 'Disk IO Read',
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.disk_write_io,
            label: 'Disk IO Write',
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: false,
            order: 1,
          },
        ],
      },
      disk_io_rate_agg: {
        label: 'IO Sum',
        metrics: [
          {
            ...storageMetrics.disk_io_rate,
            label: 'Disk IO',
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.items,
            stacked: true,
            order: 0,
          },
        ],
      },
    },
    swap: {
      swap_total: {
        label: 'Swap',
        metrics: [
          {
            ...storageMetrics.swap_used,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.swap_free,
            type: CHART_TYPE.area,
            aggregate: METRIC_AGGREGATE.sum,
            stacked: true,
            order: 1,
          },
        ],
      },
      swap_used: {
        label: 'Swap Used',
        metrics: [
          {
            ...storageMetrics.swap_used,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      swap_free: {
        label: 'Swap Free',
        metrics: [
          {
            ...storageMetrics.swap_free,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
    }
  },
  single: {
    io: {
      io_rate: {
        label: 'IO',
        metrics: [
          {
            ...storageMetrics.io_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0
          }
        ],
      },
      io_rate_b: {
        label: 'IO Back-end',
        metrics: [
          {
            ...storageMetrics.io_rate_b,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0
          },
        ],
      },
      read_io: {
        label: 'IO Read',
        metrics: [
          {
            ...storageMetrics.read_io,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      // read_b: {
      //   label: 'IO read back-end',
      //   metrics: [
      //     {
      //       ...this.metrics.read_io_b,
      //       type: CHART_TYPE.line,
      //       stacked: false,
      //       order: 0,
      //     },
      //   ],
      // },
      write_io: {
        label: 'IO Write',
        metrics: [
          {
            ...storageMetrics.write_io,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      // write_b: {
      //   label: 'IO write back-end',
      //   metrics: [
      //     {
      //       ...this.metrics.write_io_b,
      //       type: CHART_TYPE.line,
      //       stacked: false,
      //       order: 0,
      //     },
      //   ],
      // },
      io_pending: {
        label: 'IO Pending',
        metrics: [
          {
            ...storageMetrics.io_pending,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      local_write: {
        label: 'Local IO Write',
        metrics: [
          {
            ...storageMetrics.local_write_io,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      mirrored_write_io: {
        label: 'Mirrored IO Write',
        metrics: [
          {
            ...storageMetrics.mirrored_write_io,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      un_read_io: {
        label: 'Unaligned IO Read',
        metrics: [
          {
            ...storageMetrics.un_read_io,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      un_write_io: {
        label: 'Unaligned IO Write',
        metrics: [
          {
            ...storageMetrics.un_write_io,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      sum_total_io_type: {
        label: 'IO Total Type',
        metrics: [
          {
            ...storageMetrics.hdfs_io_rate,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.ops_rate,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
            label: "File Total"
          },
        ],
      },
      mod: {
        label: 'IO Mod',
        metrics: [
          {
            ...storageMetrics.read_modify_write_io,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      sum_read_io_type: {
        label: 'IO Read Type',
        metrics: [
          {
            ...storageMetrics.hdfs_read_io,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.read_ops,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
            label: "File Read"
          },
        ],
      },
      sum_write_io_type: {
        label: 'IO Write Type',
        metrics: [
          {
            ...storageMetrics.hdfs_write_io,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.write_ops,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
            label: "File Write"
          },
        ],
      },
      sum_total_io_object_type: {
        label: 'IO Total Type',
        metrics: [
          {
            ...storageMetrics.hdfs_io_rate,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.ops_rate,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
            label: "File Total"
          },
          {
            ...storageMetrics.object_io_rate,
            type: CHART_TYPE.area,
            stacked: true,
            order: 2,
          },
        ],
      },
      sum_read_io_object_type: {
        label: 'IO Read Type',
        metrics: [
          {
            ...storageMetrics.hdfs_read_io,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.read_ops,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
            label: "File Read"
          },
          {
            ...storageMetrics.object_read_io,
            type: CHART_TYPE.area,
            stacked: true,
            order: 2,
          },
        ],
      },
      sum_write_io_object_type: {
        label: 'IO Write Type',
        metrics: [
          {
            ...storageMetrics.hdfs_write_io,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.write_ops,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
            label: "File Write"
          },
          {
            ...storageMetrics.object_write_io,
            type: CHART_TYPE.area,
            stacked: true,
            order: 2,
          },
        ],
      },
      hdfs_io_rate: {
        label: 'HDFS Total',
        metrics: [
          {
            ...storageMetrics.hdfs_io_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      hdfs_read_io: {
        label: 'HDFS Read',
        metrics: [
          {
            ...storageMetrics.hdfs_read_io,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      hdfs_write_io: {
        label: 'HDFS Write',
        metrics: [
          {
            ...storageMetrics.hdfs_write_io,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      object_io_rate: {
        label: 'Object Total',
        metrics: [
          {
            ...storageMetrics.object_io_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      object_read_io: {
        label: 'Object Read',
        metrics: [
          {
            ...storageMetrics.object_read_io,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      object_write_io: {
        label: 'Object Write',
        metrics: [
          {
            ...storageMetrics.object_write_io,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      read_io_b: {
        label: 'IO Read Back-end',
        metrics: [
          {
            ...storageMetrics.read_io_b,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0
          },
        ],
      },
      write_io_b: {
        label: 'IO Write Back-end',
        metrics: [
          {
            ...storageMetrics.write_io_b,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0
          },
        ],
      },
      forward_io_rate: {
        label: 'Forward Total',
        metrics: [
          {
            ...storageMetrics.forward_io_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      initiator_io_rate: {
        label: 'Initiator IO',
        metrics: [
          {
            ...storageMetrics.initiator_io_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    ops: {
      ops_rate: {
        label: 'OPS',
        metrics: [
          {
            ...storageMetrics.ops_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      read_ops: {
        label: 'OPS Read',
        metrics: [
          {
            ...storageMetrics.read_ops,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      write_ops: {
        label: 'OPS Write',
        metrics: [
          {
            ...storageMetrics.write_ops,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      other_ops_rate: {
        label: 'OPS Other',
        metrics: [
          {
            ...storageMetrics.other_ops_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs41_total: {
        label: 'NFSv4.1 OPS Total',
        metrics: [
          {
            ...storageMetrics.nfs41_ops_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs41_read: {
        label: 'NFSv4.1 OPS Read',
        metrics: [
          {
            ...storageMetrics.nfs41_read_ops,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs41_write: {
        label: 'NFSv4.1 OPS Write',
        metrics: [
          {
            ...storageMetrics.nfs41_write_ops,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs3_total: {
        label: 'NFSv3 OPS Total',
        metrics: [
          {
            ...storageMetrics.nfs3_ops_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs3_read: {
        label: 'NFSv3 OPS Read',
        metrics: [
          {
            ...storageMetrics.nfs3_read_ops,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs3_write: {
        label: 'NFSv3 OPS Write',
        metrics: [
          {
            ...storageMetrics.nfs3_write_ops,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb2_read: {
        label: 'SMB2 OPS Read',
        metrics: [
          {
            ...storageMetrics.smb2_read_ops,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb2_write: {
        label: 'SMB2 OPS Write',
        metrics: [
          {
            ...storageMetrics.nfs41_write_ops,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      get_ops_rate: {
        label: 'GET OPS',
        metrics: [
          {
            ...storageMetrics.get_ops_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      put_ops_rate: {
        label: 'PUT OPS',
        metrics: [
          {
            ...storageMetrics.put_ops_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          }
        ]
      },
      delete_ops_rate: {
        label: 'DELETE OPS',
        metrics: [
          {
            ...storageMetrics.delete_ops_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          }
        ]
      },
      relocation_ops_rate: {
        label: 'Relocation OPS',
        metrics: [
          {
            ...storageMetrics.relocation_ops_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          }
        ]
      },
      reclaim_size: {
        label: 'Reclaim Size',
        metrics: [
          {
            ...storageMetrics.reclaim_size,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          }
        ]
      },
      nfs2_ops_rate: {
        label: 'NFSv2 OPS Total',
        metrics: [
          {
            ...storageMetrics.nfs2_ops_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs40_ops_rate: {
        label: 'NFSv4.0 OPS Total',
        metrics: [
          {
            ...storageMetrics.nfs40_ops_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb20_ops_rate: {
        label: 'SMBv2.0 OPS Total',
        metrics: [
          {
            ...storageMetrics.smb30_ops_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb21_ops_rate: {
        label: 'SMBv2.1 OPS Total',
        metrics: [
          {
            ...storageMetrics.smb21_ops_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb30_ops_rate: {
        label: 'SMBv3.0 OPS Total',
        metrics: [
          {
            ...storageMetrics.smb30_ops_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    data: {
      data_rate: {
        label: 'Data',
        metrics: [
          {
            ...storageMetrics.data_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      data_rate_b: {
        label: 'Data Back-end',
        metrics: [
          {
            ...storageMetrics.data_rate_b,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      read: {
        label: 'Read',
        metrics: [
          {
            ...storageMetrics.read,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      write: {
        label: 'Write',
        metrics: [
          {
            ...storageMetrics.write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      read_b: {
        label: 'Read Back-end',
        metrics: [
          {
            ...storageMetrics.read_b,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      write_b: {
        label: 'Write Back-end',
        metrics: [
          {
            ...storageMetrics.write_b,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      // housekeep_status: {
      //   label: 'Status',
      //   metrics: [
      //     {
      //       ...this.metrics.housekeep_status,
      //       type: CHART_TYPE.line,
      //       stacked: false,
      //       order: 0,
      //     },
      //   ],
      // },
      housekeep_pend_data: {
        label: 'Pending Data',
        metrics: [
          {
            ...storageMetrics.housekeep_pend_data,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      dedupe_ratio: {
        label: 'Dedupe Ratio',
        metrics: [
          {
            ...storageMetrics.dedupe_ratio,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      stream_rate: {
        label: 'Stream',
        metrics: [
          {
            ...storageMetrics.stream_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      logical_data_read: {
        label: 'Logical Read',
        metrics: [
          {
            ...storageMetrics.logical_data_read,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      logical_data_write: {
        label: 'Logical Write',
        metrics: [
          {
            ...storageMetrics.logical_data_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      local_write: {
        label: 'Local Write',
        metrics: [
          {
            ...storageMetrics.local_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      mirrored_write: {
        label: 'Mirrored Write',
        metrics: [
          {
            ...storageMetrics.mirrored_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      scanned_srcs: {
        label: 'Scanned Sources',
        metrics: [
          {
            ...storageMetrics.scanned_srcs,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      file_data_rate: {
        label: 'File Data',
        metrics: [
          {
            ...storageMetrics.file_data_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      file_read: {
        label: 'File Read',
        metrics: [
          {
            ...storageMetrics.file_read,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      file_write: {
        label: 'File Write',
        metrics: [
          {
            ...storageMetrics.file_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs41_total: {
        label: 'NFSv4.1 Data Total',
        metrics: [
          {
            ...storageMetrics.nfs41_data_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs41_read: {
        label: 'NFSv4.1 Data Read',
        metrics: [
          {
            ...storageMetrics.nfs41_read,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs41_write: {
        label: 'NFSv4.1 Data Write',
        metrics: [
          {
            ...storageMetrics.nfs41_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs3_total: {
        label: 'NFSv3 Data Total',
        metrics: [
          {
            ...storageMetrics.nfs3_data_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs3_read: {
        label: 'NFSv3 Data Read',
        metrics: [
          {
            ...storageMetrics.nfs3_read,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs3_write: {
        label: 'NFSv3 Data Write',
        metrics: [
          {
            ...storageMetrics.nfs3_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb2_total: {
        label: 'SMB2 Data Total',
        metrics: [
          {
            ...storageMetrics.smb2_data_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb2_read: {
        label: 'SMB2 Data Read',
        metrics: [
          {
            ...storageMetrics.smb2_read,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb2_write: {
        label: 'SMB2 Data Write',
        metrics: [
          {
            ...storageMetrics.smb2_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      sum_total_data_type: {
        label: 'Data Total Type',
        metrics: [
          {
            ...storageMetrics.hdfs_data_rate,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.file_data_rate,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.object_data_rate,
            type: CHART_TYPE.area,
            stacked: true,
            order: 2,
          },
        ],
      },
      sum_read_data_type: {
        label: 'Data Read Type',
        metrics: [
          {
            ...storageMetrics.hdfs_read,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.file_read,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.object_read,
            type: CHART_TYPE.area,
            stacked: true,
            order: 2,
          },
        ],
      },
      sum_write_data_type: {
        label: 'Data Write Type',
        metrics: [
          {
            ...storageMetrics.hdfs_write,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.file_write,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.object_write,
            type: CHART_TYPE.area,
            stacked: true,
            order: 2,
          },
        ],
      },
      hdfs_data_rate: {
        label: 'HDFS Total',
        metrics: [
          {
            ...storageMetrics.hdfs_data_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      hdfs_read: {
        label: 'HDFS Read',
        metrics: [
          {
            ...storageMetrics.hdfs_read,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      hdfs_write: {
        label: 'HDFS Write',
        metrics: [
          {
            ...storageMetrics.hdfs_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      object_data_rate: {
        label: 'Object Total',
        metrics: [
          {
            ...storageMetrics.object_data_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      object_read: {
        label: 'Object Read',
        metrics: [
          {
            ...storageMetrics.object_read,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      object_write: {
        label: 'Object Write',
        metrics: [
          {
            ...storageMetrics.object_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      data_in: {
        label: 'Data IN',
        metrics: [
          {
            ...storageMetrics.data_in,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      data_out: {
        label: 'Data OUT',
        metrics: [
          {
            ...storageMetrics.data_out,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      data_rw_in: {
        label: 'Mod IN',
        metrics: [
          {
            ...storageMetrics.data_rw_in,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      data_rw_out: {
        label: 'Mod OUT',
        metrics: [
          {
            ...storageMetrics.data_rw_out,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      get_data_rate: {
        label: 'Data GET',
        metrics: [
          {
            ...storageMetrics.get_data_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      put_data_rate: {
        label: 'Data PUT',
        metrics: [
          {
            ...storageMetrics.put_data_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      s3_rx: {
        label: 'S3 Rx',
        metrics: [
          {
            ...storageMetrics.s3_rx,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      s3_tx: {
        label: 'S3 Tx',
        metrics: [
          {
            ...storageMetrics.s3_tx,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      s3_total: {
        label: 'S3 Total',
        metrics: [
          {
            ...storageMetrics.s3_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      sofs_read: {
        label: 'SOFS Read',
        metrics: [
          {
            ...storageMetrics.sofs_read,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      sofs_write: {
        label: 'SOFS Write',
        metrics: [
          {
            ...storageMetrics.sofs_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      sofs_data_rate: {
        label: 'SOFS Data',
        metrics: [
          {
            ...storageMetrics.sofs_data_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      initiator_data_rate: {
        label: 'Initiator Data',
        metrics: [
          {
            ...storageMetrics.initiator_data_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      }
    },
    resp_t: {
      resp_t: {
        label: 'Latency',
        metrics: [
          {
            ...storageMetrics.resp_t,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      resp_t_r: {
        label: 'Latency Read',
        metrics: [
          {
            ...storageMetrics.resp_t_r,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      resp_t_w: {
        label: 'Latency Write',
        metrics: [
          {
            ...storageMetrics.resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      resp_t_b: {
        label: 'Latency Back-end',
        metrics: [
          {
            ...storageMetrics.resp_t_b,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      resp_t_r_b: {
        label: 'Latency Read Back-end',
        metrics: [
          {
            ...storageMetrics.resp_t_r_b,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      resp_t_w_b: {
        label: 'Latency Write Back-end',
        metrics: [
          {
            ...storageMetrics.resp_t_w_b,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      resp_t_prep_r: {
        label: 'Prep read',
        metrics: [
          {
            ...storageMetrics.resp_t_prep_r,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      resp_t_prep_w: {
        label: 'Prep write',
        metrics: [
          {
            ...storageMetrics.resp_t_prep_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      resp_t_prep_rw: {
        label: 'Prep',
        metrics: [
          {
            ...storageMetrics.resp_t_prep_rw,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      resp_t_proc_r: {
        label: 'Proc read',
        metrics: [
          {
            ...storageMetrics.resp_t_proc_r,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      resp_t_proc_w: {
        label: 'Proc write',
        metrics: [
          {
            ...storageMetrics.resp_t_proc_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      resp_t_rw: {
        label: 'Mod', //read-modify-write
        metrics: [
          {
            ...storageMetrics.resp_t_rw,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      resp_t_proc_rw: {
        label: 'Proc',
        metrics: [
          {
            ...storageMetrics.resp_t_proc_rw,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      mod: {
        label: 'Mod',
        metrics: [
          {
            ...storageMetrics.resp_t_rw,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      mds: {
        label: 'Latency mds',
        metrics: [
          {
            ...storageMetrics.resp_t_reply,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.resp_t_jflush,
            type: CHART_TYPE.line,
            stacked: false,
            order: 1,
          },
        ],
      },
      server: {
        label: 'Latency file',
        metrics: [
          {
            ...storageMetrics.resp_t_open,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.resp_t_rename,
            type: CHART_TYPE.line,
            stacked: false,
            order: 1,
          },
          {
            ...storageMetrics.resp_t_create,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
          },
          {
            ...storageMetrics.resp_t_mknode,
            type: CHART_TYPE.line,
            stacked: false,
            order: 3,
          },
          {
            ...storageMetrics.resp_t_gflock,
            type: CHART_TYPE.line,
            stacked: false,
            order: 4,
          },
          {
            ...storageMetrics.resp_t_getattr,
            type: CHART_TYPE.line,
            stacked: false,
            order: 5,
          },
          {
            ...storageMetrics.resp_t_sattr,
            type: CHART_TYPE.line,
            stacked: false,
            order: 6,
          },
        ],
      },
      dir: {
        label: 'Latency dir',
        metrics: [
          {
            ...storageMetrics.resp_t_mkdir,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.resp_t_readdir,
            type: CHART_TYPE.line,
            stacked: false,
            order: 1,
          },
          {
            ...storageMetrics.resp_t_rmdir,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
          }
        ],
      },
      port_resp_t: {
        label: 'Port Latency',
        metrics: [
          {
            ...storageMetrics.port_resp_t,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      port_resp_t_r: {
        label: 'Port Read Latency',
        metrics: [
          {
            ...storageMetrics.port_resp_t,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      port_resp_t_w: {
        label: 'Port Write Latency',
        metrics: [
          {
            ...storageMetrics.port_resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      disk_resp_t: {
        label: 'Disk Latency',
        metrics: [
          {
            ...storageMetrics.disk_resp_t,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      disk_resp_t_r: {
        label: 'Disk Read Latency',
        metrics: [
          {
            ...storageMetrics.disk_resp_t_r,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      disk_resp_t_w: {
        label: 'Disk Write Latency',
        metrics: [
          {
            ...storageMetrics.disk_resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      metadata_resp_t: {
        label: 'Metadata Latency',
        metrics: [
          {
            ...storageMetrics.metadata_resp_t,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      disk_stripe_resp_t_w: {
        label: 'Disk Stripe Write Latency',
        metrics: [
          {
            ...storageMetrics.disk_stripe_resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      local_write: {
        label: 'Local Latency Write',
        metrics: [
          {
            ...storageMetrics.local_resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      mirrored_resp_t_w: {
        label: 'Mirrored Latency Write',
        metrics: [
          {
            ...storageMetrics.mirrored_resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      san_resp_t_r: {
        label: 'SAN Latency Read',
        metrics: [
          {
            ...storageMetrics.san_resp_t_r,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      san_local_resp_t_w: {
        label: 'SAN Local Latency Write',
        metrics: [
          {
            ...storageMetrics.san_local_resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      san_mirrored_resp_t_w: {
        label: 'SAN Mirrored Latency Write',
        metrics: [
          {
            ...storageMetrics.san_mirrored_resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      service_resp_t_r: {
        label: 'Service Latency Read',
        metrics: [
          {
            ...storageMetrics.service_resp_t_r,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      service_local_resp_t_w: {
        label: 'Service Local Latency Write',
        metrics: [
          {
            ...storageMetrics.service_local_resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      service_mirrored_resp_t_w: {
        label: 'Service Mirrored Latency Write',
        metrics: [
          {
            ...storageMetrics.service_mirrored_resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      queue_resp_t_r: {
        label: 'Queue Latency Read',
        metrics: [
          {
            ...storageMetrics.queue_resp_t_r,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      queue_local_resp_t_w: {
        label: 'Queue Local Latency Write',
        metrics: [
          {
            ...storageMetrics.queue_local_resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      queue_mirrored_resp_t_w: {
        label: 'Queue Mirrored Latency Write',
        metrics: [
          {
            ...storageMetrics.queue_mirrored_resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      san_resp_t_w: {
        label: 'SAN Latency Write',
        metrics: [
          {
            ...storageMetrics.san_resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      service_resp_t_w: {
        label: 'Service Latency Write',
        metrics: [
          {
            ...storageMetrics.service_resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      queue_resp_t_w: {
        label: 'Queue Latency Write',
        metrics: [
          {
            ...storageMetrics.queue_resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      acknowledge_time: {
        label: 'Acknowledge Time',
        metrics: [
          {
            ...storageMetrics.acknowledge_time,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      ops_total: {
        label: 'OPS Latency',
        metrics: [
          {
            ...storageMetrics.ops_resp_t,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      ops_read: {
        label: 'OPS Latency Read',
        metrics: [
          {
            ...storageMetrics.ops_resp_t_r,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      ops_write: {
        label: 'OPS Latency Write',
        metrics: [
          {
            ...storageMetrics.ops_resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs41_total: {
        label: 'NFSv4.1 Latency',
        metrics: [
          {
            ...storageMetrics.nfs41_resp_t,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs41_read: {
        label: 'NFSv4.1 Latency Read',
        metrics: [
          {
            ...storageMetrics.nfs41_resp_t_r,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs41_write: {
        label: 'NFSv4.1 Latency Write',
        metrics: [
          {
            ...storageMetrics.nfs41_resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs3_total: {
        label: 'NFSv3 Latency',
        metrics: [
          {
            ...storageMetrics.nfs3_resp_t,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs3_read: {
        label: 'NFSv3 Latency Read',
        metrics: [
          {
            ...storageMetrics.nfs3_resp_t_r,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs3_write: {
        label: 'NFSv3 Latency Write',
        metrics: [
          {
            ...storageMetrics.nfs3_resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb2_total: {
        label: 'SMB2 Latency',
        metrics: [
          {
            ...storageMetrics.smb2_resp_t,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb2_read: {
        label: 'SMB2 Latency Read',
        metrics: [
          {
            ...storageMetrics.smb2_resp_t_r,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb2_write: {
        label: 'SMB2 Latency Write',
        metrics: [
          {
            ...storageMetrics.smb2_resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      sum_breakdown: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.resp_t_r,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.resp_t_commit,
            type: CHART_TYPE.line,
            stacked: false,
            order: 1,
          },
          {
            ...storageMetrics.resp_t_submit,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
          },
          {
            ...storageMetrics.resp_t_throt,
            type: CHART_TYPE.line,
            stacked: false,
            order: 3,
          },
        ],
      },
      other: {
        label: 'Latency Other',
        metrics: [
          {
            ...storageMetrics.other_resp_t,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      get: {
        label: 'Latency GET',
        metrics: [
          {
            ...storageMetrics.get_resp_t,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      put: {
        label: 'Latency PUT',
        metrics: [
          {
            ...storageMetrics.put_resp_t,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      post: {
        label: 'Latency POST',
        metrics: [
          {
            ...storageMetrics.post_resp_t,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      unknown: {
        label: 'Latency Unknown',
        metrics: [
          {
            ...storageMetrics.unknown_resp_t,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      delete: {
        label: 'Latency DELETE',
        metrics: [
          {
            ...storageMetrics.delete_resp_t,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      s3_ttfb: {
        label: 'S3 TTFB',
        metrics: [
          {
            ...storageMetrics.s3_ttfb,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      s3_ttfb_ro: {
        label: 'S3 TTFB RO',
        metrics: [
          {
            ...storageMetrics.s3_ttfb_ro,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      initiator_resp_t: {
        label: 'Initiator Latency',
        metrics: [
          {
            ...storageMetrics.initiator_resp_t,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    capacity: {
      sum_capacity: {
        label: 'Capacity',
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
            order: 1,
          },
          {
            ...storageMetrics.capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
            color: Color.palette.black,
          },
        ],
      },
      sum_metadata_capacity: {
        label: 'Metadata Capacity',
        metrics: [
          {
            ...storageMetrics.metadata_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.metadata_capacity_free,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.metadata_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
            color: Color.palette.black,
          },
        ],
      },
      sum_capacity_logical: {
        label: 'Logical Capacity',
        metrics: [
          {
            ...storageMetrics.logical_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.logical_capacity_free,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.logical_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
            color: Color.palette.black,
          },
        ],
      },
      sum_capacity_logical_child_pool: {
        label: 'Logical Capacity',
        metrics: [
          {
            ...storageMetrics.logical_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.child_pool_capacity_total,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.logical_capacity_free,
            type: CHART_TYPE.area,
            stacked: true,
            order: 2,
          },
          {
            ...storageMetrics.logical_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 3,
            color: Color.palette.black,
          },
        ],
      },
      sum_capacity_logical_swiz_volume: {
        label: 'Logical Capacity',
        metrics: [
          {
            ...storageMetrics.logical_capacity_used_before_reduction,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.logical_capacity_real,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.thin_saving_capacity,
            type: CHART_TYPE.area,
            stacked: true,
            order: 2,
          },
          {
            ...storageMetrics.logical_capacity_provisioned,
            type: CHART_TYPE.line,
            stacked: false,
            order: 3,
            color: Color.palette.black,
          },
        ],
      },
      sum_system_capacity: {
        label: 'System Capacity',
        metrics: [
          {
            ...storageMetrics.system_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.system_capacity_free,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.system_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
            color: Color.palette.black,
          },
        ],
      },
      sum_user_capacity: {
        label: 'User Capacity',
        metrics: [
          {
            ...storageMetrics.user_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.user_capacity_free,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.user_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
            color: Color.palette.black,
          },
        ],
      },
      sum_capacity_virtual: {
        label: 'Capacity',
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
            order: 1,
          },
          {
            ...storageMetrics.capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
            color: Color.palette.black,
          },
          {
            ...storageMetrics.virtual_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 3,
            color: Color.palette.brownDark,
          },
        ],
      },
      sum_capacity_spare: {
        label: 'Spare Capacity',
        metrics: [
          {
            ...storageMetrics.spare_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.spare_capacity_free,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.spare_capacity_total,
            label: "Spare Capacity Total",
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
            color: Color.palette.black,
          },
        ],
      },
      sum_capacity_user: {
        label: 'User Capacity',
        metrics: [
          {
            ...storageMetrics.user_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
            color: Color.palette.red,
          },
          {
            ...storageMetrics.user_capacity_free,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
            color: Color.palette.green,
          },
          {
            ...storageMetrics.user_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
            color: Color.palette.black,
          },
        ],
      },
      sum_capacity_user_allocated: {
        label: 'User Capacity',
        metrics: [
          {
            ...storageMetrics.user_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
            color: Color.palette.red,
          },
          {
            ...storageMetrics.user_capacity_free,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
            color: Color.palette.green,
          },
          {
            ...storageMetrics.user_capacity_allocated,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
            color: Color.palette.black,
          },
        ],
      },
      sum_capacity_snapshot: {
        label: 'Snapshot Capacity',
        metrics: [
          {
            ...storageMetrics.snapshot_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
            color: Color.palette.red
          },
          {
            ...storageMetrics.snapshot_capacity_free,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
            color: Color.palette.green,
          },
          {
            ...storageMetrics.snapshot_capacity_allocated,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
            color: Color.palette.black,
          },
        ],
      },
      sum_capacity_effective: {
        label: 'Effective Capacity',
        metrics: [
          {
            ...storageMetrics.effective_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
            color: Color.palette.red
          },
          {
            ...storageMetrics.effective_capacity_free,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
            color: Color.palette.green,
          },
          {
            ...storageMetrics.effective_capacity_allocated,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
            color: Color.palette.black,
          },
        ],
      },
      sum_capacity_swiz_volume: {
        label: 'Capacity',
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
            order: 1,
            label: 'Total Savings'
          },
          {
            ...storageMetrics.capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
            color: Color.palette.black,
            label: 'Total Provisioned'
          },
        ],
      },
      sum_capacity_volume: {
        label: 'Capacity',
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
            order: 1,
          },
          {
            ...storageMetrics.capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
            color: Color.palette.black,
          },
        ],
      },
      capacity_data_in: {
        label: 'Data In',
        metrics: [
          {
            ...storageMetrics.capacity_data_in,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.metric.read,
          },
        ],
      },
      capacity_logical_usage: {
        label: 'Logical Usage',
        metrics: [
          {
            ...storageMetrics.capacity_logical_usage,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.metric.read
          },
        ],
      },
      capacity_data_written: {
        label: 'Data Written',
        metrics: [
          {
            ...storageMetrics.capacity_data_written,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.metric.write,
          },
        ],
      },
      capacity_data_reduction: {
        label: 'Data Reduction',
        metrics: [
          {
            ...storageMetrics.capacity_data_reduction,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.metric.read
          },
        ],
      },
      data_reduction: {
        label: 'Data Reduction',
        metrics: [
          {
            ...storageMetrics.data_reduction,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.metric.read
          },
        ],
      },
      capacity_storage_consumed: {
        label: 'Storage Consumed',
        metrics: [
          {
            ...storageMetrics.capacity_storage_consumed,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.metric.read
          },
        ],
      },
      formatted_capacity_total: {
        label: 'Formatted',
        metrics: [
          {
            ...storageMetrics.format_replication_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
            color: Color.palette.blue,
          },
          {
            ...storageMetrics.format_snapshot_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
            color: Color.palette.orange,
          },
          {
            ...storageMetrics.format_data_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 2,
            color: Color.palette.red,
          },
          {
            ...storageMetrics.format_raid_capacity_free,
            type: CHART_TYPE.area,
            stacked: true,
            order: 3,
            color: Color.palette.green,
          },
          {
            ...storageMetrics.format_raid_capacity_used,
            type: CHART_TYPE.line,
            stacked: false,
            order: 4,
            color: Color.palette.redDark,
          },
          {
            ...storageMetrics.format_raid_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 5,
            color: Color.palette.black,
          },
        ],
      },
      formatted_capacity_virtual: {
        label: 'Formatted',
        metrics: [
          {
            ...storageMetrics.format_replication_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
            color: Color.palette.blue,
          },
          {
            ...storageMetrics.format_snapshot_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
            color: Color.palette.orange,
          },
          {
            ...storageMetrics.format_data_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 2,
            color: Color.palette.red,
          },
          {
            ...storageMetrics.format_raid_capacity_free,
            type: CHART_TYPE.area,
            stacked: true,
            order: 3,
            color: Color.palette.green,
          },
          {
            ...storageMetrics.virtual_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 4,
            color: Color.palette.brownDark,
            label: 'Virtual',
          },
          {
            ...storageMetrics.format_raid_capacity_used,
            type: CHART_TYPE.line,
            stacked: false,
            order: 5,
            color: Color.palette.redDark,
          },
          {
            ...storageMetrics.format_raid_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 6,
            color: Color.palette.black,
          },
        ],
      },
      formatted_capacity_virtual_pool: {
        label: 'Formatted',
        metrics: [
          {
            ...storageMetrics.format_replication_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
            color: Color.palette.blue,
          },
          {
            ...storageMetrics.format_snapshot_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
            color: Color.palette.orange,
          },
          {
            ...storageMetrics.format_data_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 2,
            color: Color.palette.red,
          },
          {
            ...storageMetrics.format_child_pool_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 3,
            color: Color.palette.greenDark,
          },
          {
            ...storageMetrics.format_raid_capacity_free,
            type: CHART_TYPE.area,
            stacked: true,
            order: 4,
            color: Color.palette.green,
          },
          {
            ...storageMetrics.virtual_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 5,
            color: Color.palette.brownDark,
            label: 'Virtual',
          },
          {
            ...storageMetrics.format_raid_capacity_used,
            type: CHART_TYPE.line,
            stacked: false,
            order: 6,
            color: Color.palette.redDark,
          },
          {
            ...storageMetrics.format_raid_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 7,
            color: Color.palette.black,
          },
        ],
      },
      formatted_capacity_total_vspg: {
        label: 'Formatted',
        metrics: [
          {
            ...storageMetrics.format_reserved_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
            color: Color.palette.blue,
          },
          {
            ...storageMetrics.format_snapshot_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
            color: Color.palette.orange,
          },
          {
            ...storageMetrics.format_data_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 2,
            color: Color.palette.red,
          },
          {
            ...storageMetrics.capacity_free,
            type: CHART_TYPE.area,
            stacked: true,
            order: 3,
            color: Color.palette.green,
          },
          {
            ...storageMetrics.virtual_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 4,
            color: Color.palette.brownDark,
            label: 'Virtual',
          },
        ],
      },
      oversubscr: {
        label: 'Oversubscription',
        metrics: [
          {
            ...storageMetrics.capacity_oversubscr,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      raw_capacity_total: {
        label: 'Raw',
        metrics: [
          {
            ...storageMetrics.raw_replication_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
            color: Color.palette.blue,
          },
          {
            ...storageMetrics.raw_snapshot_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
            color: Color.palette.orange,
          },
          {
            ...storageMetrics.raw_data_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 2,
            color: Color.palette.red,
          },
          {
            ...storageMetrics.raw_raid_capacity_free,
            type: CHART_TYPE.area,
            stacked: true,
            order: 3,
            color: Color.palette.green,
          },
          {
            ...storageMetrics.raw_raid_capacity_used,
            type: CHART_TYPE.line,
            stacked: false,
            order: 4,
            color: Color.palette.redDark,
          },
          {
            ...storageMetrics.raw_raid_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 5,
            color: Color.palette.black,
          },
        ],
      },
      raw_capacity_total_pool: {
        label: 'Raw',
        metrics: [
          {
            ...storageMetrics.raw_replication_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
            color: Color.palette.blue,
          },
          {
            ...storageMetrics.raw_snapshot_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
            color: Color.palette.orange,
          },
          {
            ...storageMetrics.raw_data_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 2,
            color: Color.palette.red,
          },
          {
            ...storageMetrics.raw_child_pool_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 3,
            color: Color.palette.greenDark,
          },
          {
            ...storageMetrics.raw_raid_capacity_free,
            type: CHART_TYPE.area,
            stacked: true,
            order: 4,
            color: Color.palette.green,
          },
          {
            ...storageMetrics.raw_raid_capacity_used,
            type: CHART_TYPE.line,
            stacked: false,
            order: 5,
            color: Color.palette.redDark,
          },
          {
            ...storageMetrics.raw_raid_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 6,
            color: Color.palette.black,
          },
        ],
      },
      raw_capacity_total_vspg: {
        label: 'Raw Total',
        metrics: [
          {
            ...storageMetrics.raw_data_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
            color: Color.palette.red,
          },
          {
            ...storageMetrics.spare_capacity_total,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
            color: Color.palette.blue,
          },
          {
            ...storageMetrics.raw_capacity_free,
            type: CHART_TYPE.area,
            stacked: true,
            order: 2,
            color: Color.palette.green,
          },
        ],
      },
      capacity_used: {
        label: 'Used',
        metrics: [
          {
            ...storageMetrics.capacity_used,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      effective_capacity_used: {
        label: 'Effective Used',
        metrics: [
          {
            ...storageMetrics.effective_capacity_used,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      sum_capacity_compellent: {
        label: 'Capacity',
        metrics: [
          {
            ...storageMetrics.capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            color: Color.palette.red,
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
            ...storageMetrics.unused_capacity_total,
            type: CHART_TYPE.area,
            stacked: true,
            color: Color.palette.blue,
            order: 2,
          },
          {
            ...storageMetrics.spare_capacity_total,
            type: CHART_TYPE.area,
            stacked: true,
            color: Color.palette.orange,
            order: 3,
          },
          {
            ...storageMetrics.capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 4,
            color: Color.palette.black,
          },
        ],
      },
      used_compellent: {
        label: 'Used',
        metrics: [
          {
            ...storageMetrics.capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.unused_capacity_total,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.spare_capacity_total,
            type: CHART_TYPE.area,
            stacked: true,
            order: 2,
          },
        ],
      },
      sum_capacity_used: {
        label: 'Used Total',
        metrics: [
          {
            ...storageMetrics.sum_capacity_used,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      free: {
        label: 'Free',
        metrics: [
          {
            ...storageMetrics.capacity_free,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      capacity_used_percent: {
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
      logical_capacity_used: {
        label: 'Logical Used',
        metrics: [
          {
            ...storageMetrics.logical_capacity_used,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      logical_capacity_free: {
        label: 'Logical Free',
        metrics: [
          {
            ...storageMetrics.logical_capacity_free,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      logical_capacity_used_percent: {
        label: 'Logical Used %',
        metrics: [
          {
            ...storageMetrics.logical_capacity_used_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      effective_capacity_used_percent: {
        label: 'Effective Used %',
        metrics: [
          {
            ...storageMetrics.effective_capacity_used_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      system_capacity_used_percent: {
        label: 'System Used %',
        metrics: [
          {
            ...storageMetrics.system_capacity_used_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      user_used_percent: {
        label: 'User Used %',
        metrics: [
          {
            ...storageMetrics.user_capacity_used_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      spare_used_percent: {
        label: 'Spare Used %',
        metrics: [
          {
            ...storageMetrics.spare_capacity_used_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      sum_capacity_used_percent: {
        label: 'Used Total %',
        metrics: [
          {
            ...storageMetrics.sum_capacity_used_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      fmc_compression_saving: {
        label: 'FMC Compression',
        metrics: [
          {
            ...storageMetrics.fmc_compression_saving,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      used_virtual: {
        label: 'Used Virtual',
        metrics: [
          {
            ...storageMetrics.virtual_capacity_used,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      fmc_compression_percent: {
        label: 'FMC Compression %',
        metrics: [
          {
            ...storageMetrics.fmc_compression_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      dkc_compression_saving: {
        label: 'DKC Compression',
        metrics: [
          {
            ...storageMetrics.dkc_compression_saving,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      dkc_compression_percent: {
        label: 'DKC Compression %',
        metrics: [
          {
            ...storageMetrics.dkc_compression_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      dkc_dedupe_saving: {
        label: 'DKC Deduplication',
        metrics: [
          {
            ...storageMetrics.dkc_dedupe_saving,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      dkc_dedupe_percent: {
        label: 'DKC Deduplicattion %',
        metrics: [
          {
            ...storageMetrics.dkc_dedupe_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      dkc_zpr_saving: {
        label: 'DKC ZPR',
        metrics: [
          {
            ...storageMetrics.dkc_zpr_saving,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      dkc_zpr_percent: {
        label: 'DKC ZPR %',
        metrics: [
          {
            ...storageMetrics.dkc_zpr_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      user_capacity_used: {
        label: 'Used User',
        metrics: [
          {
            ...storageMetrics.user_capacity_used,
            type: CHART_TYPE.area,
            stacked: false,
            order: 0,
          },
        ],
      },
      snapshot_capacity_used: {
        label: 'Used Snapshot',
        metrics: [
          {
            ...storageMetrics.snapshot_capacity_used,
            type: CHART_TYPE.area,
            stacked: false,
            order: 0,
          },
        ],
      },
      virtual_capacity_total: {
        label: 'Virtual',
        metrics: [
          {
            ...storageMetrics.virtual_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.palette.brownDark
          },
        ],
      },
      capacity_allocated: {
        label: 'Allocated',
        metrics: [
          {
            ...storageMetrics.capacity_allocated,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      user_capacity_allocated: {
        label: 'Allocated User',
        metrics: [
          {
            ...storageMetrics.user_capacity_allocated,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      snapshot_capacity_allocated: {
        label: 'Allocated Snapshot',
        metrics: [
          {
            ...storageMetrics.snapshot_capacity_allocated,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      raw_capacity_used: {
        label: 'Used Raw',
        metrics: [
          {
            ...storageMetrics.raw_capacity_used,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.palette.redDark,
          },
        ],
      },
      disk_size: {
        label: 'Size On Disk',
        metrics: [
          {
            ...storageMetrics.disk_size,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      dedupe_ratio_percent: {
        label: 'Ratio',
        metrics: [
          {
            ...storageMetrics.dedupe_ratio_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      capacity_total: {
        label: 'Capacity',
        metrics: [
          {
            ...storageMetrics.capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      total_aggregated: {
        label: 'Capacity',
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
            order: 1,
          },
          {
            ...storageMetrics.virtual_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
            color: Color.palette.brownDark,
          },
        ],
      },
      total_compression_factor: {
        label: 'Compression',
        metrics: [
          {
            ...storageMetrics.total_comp_factor,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      sum_compression_factor: {
        label: 'Compression',
        metrics: [
          {
            ...storageMetrics.total_comp_factor,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.global_comp_factor,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.local_comp_factor,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      compression_saving: {
        label: 'Compression',
        metrics: [
          {
            ...storageMetrics.compression_saving,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      dedupe_saving: {
        label: 'Deduplication',
        metrics: [
          {
            ...storageMetrics.dedupe_saving,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      dedupe_compression: {
        label: 'Dedupe & Compression',
        metrics: [
          {
            ...storageMetrics.physical_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
            color: Color.palette.red
          },
          {
            ...storageMetrics.fmc_compression_saving,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1
          },
          {
            ...storageMetrics.dkc_compression_saving,
            type: CHART_TYPE.area,
            stacked: true,
            order: 2
          },
          {
            ...storageMetrics.dkc_dedupe_saving,
            type: CHART_TYPE.area,
            stacked: true,
            order: 3,
          },
          {
            ...storageMetrics.dkc_zpr_saving,
            type: CHART_TYPE.area,
            stacked: true,
            order: 4,
          },
          {
            ...storageMetrics.physical_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 5,
            color: Color.palette.black,
          },
        ],
      },
      tier0_capacity_total: {
        label: 'Tier 0',
        metrics: [
          {
            ...storageMetrics.tier0_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      tier1_capacity_total: {
        label: 'Tier 1',
        metrics: [
          {
            ...storageMetrics.tier1_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      tier2_capacity_total: {
        label: 'Tier 2',
        metrics: [
          {
            ...storageMetrics.tier2_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      sum_compression_capacity: {
        label: 'Compression Total',
        metrics: [
          {
            ...storageMetrics.capacity_total,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
            color: Color.palette.black
          },
          {
            ...storageMetrics.capacity_used,
            type: CHART_TYPE.area,
            stacked: false,
            order: 1,
            color: Color.palette.red
          },
          {
            ...storageMetrics.reduction_involved_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
            label: 'Pre-saving',
          },
          {
            ...storageMetrics.virtual_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 3,
          },
        ],
      },
      data_reduction_ratio: {
        label: 'Data Reduction',
        metrics: [
          {
            ...storageMetrics.data_reduction_ratio,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      replication_capacity_total: {
        label: 'Replication',
        metrics: [
          {
            ...storageMetrics.replication_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      capacity_ingested: {
        label: 'Ingested',
        metrics: [
          {
            ...storageMetrics.capacity_ingested,
            type: CHART_TYPE.line,
            stacked: true,
            order: 0,
          }
        ]
      },
      used_quota: {
        label: 'Used',
        metrics: [
          {
            ...storageMetrics.capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
            color: Color.palette.red
          },
          {
            ...storageMetrics.quota,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
            color: Color.palette.black
          }
        ],
      },
      compaction_ratio: {
        label: 'Compaction',
        metrics: [
          {
            ...storageMetrics.compaction_ratio,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      compression_ratio: {
        label: 'Compression',
        metrics: [
          {
            ...storageMetrics.compression_ratio,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      sw_compression_ratio: {
        label: 'SW Compression Ratio',
        metrics: [
          {
            ...storageMetrics.sw_compression_ratio,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      hw_compression_ratio: {
        label: 'HW Compression Ratio',
        metrics: [
          {
            ...storageMetrics.hw_compression_ratio,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      hw_compression_saving: {
        label: 'HW Compression Savings',
        metrics: [
          {
            ...storageMetrics.hw_compression_saving,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      sw_compression_saving: {
        label: 'SW Compression Savings',
        metrics: [
          {
            ...storageMetrics.sw_compression_saving,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
            order: 0,
          },
        ],
      },
      dedupe_saving_percent: {
        label: 'Deduplication %',
        metrics: [
          {
            ...storageMetrics.dedupe_saving_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      thin_saving: {
        label: 'Thin Provisioning',
        metrics: [
          {
            ...storageMetrics.thin_saving,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      logical_capacity_provisioned: {
        label: 'Logical Provisioned',
        metrics: [
          {
            ...storageMetrics.logical_capacity_provisioned,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      logical_capacity_overprovisioned: {
        label: 'Logical Overprovisioned',
        metrics: [
          {
            ...storageMetrics.logical_capacity_overprovisioned,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      total_saving: {
        label: 'Total Savings',
        metrics: [
          {
            ...storageMetrics.total_saving,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      capacity_overallocation_percent: {
        label: 'Capacity Overallocation',
        metrics: [
          {
            ...storageMetrics.capacity_overallocation_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      data_reduction_percent: {
        label: 'Data Reduction',
        metrics: [
          {
            ...storageMetrics.data_reduction_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      pre_compression_capacity_used: {
        label: 'Pre-Compression',
        metrics: [
          {
            ...storageMetrics.pre_compression_capacity_used,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      sum_capacity_isilon: {
        label: 'Capacity',
        metrics: [
          {
            ...storageMetrics.capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            color: Color.palette.red,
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
            ...storageMetrics.spare_capacity_total,
            type: CHART_TYPE.area,
            stacked: true,
            color: Color.palette.orange,
            order: 2,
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
      used_isilon: {
        label: 'Used',
        metrics: [
          {
            ...storageMetrics.capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.spare_capacity_total,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
          },
        ],
      },
      physical_capacity_pureblade: {
        label: 'Physical Capacity',
        metrics: [
          {
            ...storageMetrics.physical_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
            color: Color.palette.red
          },
          {
            ...storageMetrics.snapshot_capacity_used,
            label: 'Capacity Snapshot Used',
            type: CHART_TYPE.area,
            stacked: true,
            order: 1
          },
          {
            ...storageMetrics.physical_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2
          },
        ],
      },
      total_reduction_ratio: {
        label: 'Total Reduction',
        metrics: [
          {
            ...storageMetrics.total_reduction_ratio,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      physical_capacity_used_percent: {
        label: 'Physical Used %',
        metrics: [
          {
            ...storageMetrics.physical_capacity_used_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      sum_physical_capacity: {
        label: 'Physical Capacity',
        metrics: [
          {
            ...storageMetrics.physical_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.physical_capacity_free,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.physical_capacity_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
            color: Color.palette.black,
          },
        ],
      },
      physical_capacity_used: {
        label: 'Physical Used',
        metrics: [
          {
            ...storageMetrics.physical_capacity_used,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      effective_ratio: {
        label: 'Effective',
        metrics: [
          {
            ...storageMetrics.efficiency_ratio,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      capacity_quota: {
        label: 'Capacity',
        metrics: [
          {
            ...storageMetrics.logical_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
            color: Color.metric.usedArea,
          },
          {
            ...storageMetrics.physical_capacity_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
            color: Color.palette.orangeDark,
            label: 'Physical Used',
          },
          {
            ...storageMetrics.hard_quota,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
            color: Color.palette.redDark,
          },
          {
            ...storageMetrics.soft_quota,
            type: CHART_TYPE.line,
            stacked: false,
            order: 3,
            color: Color.palette.yellowDark,
          },
          {
            ...storageMetrics.advisory_quota,
            type: CHART_TYPE.line,
            stacked: false,
            order: 4,
            color: Color.palette.greenDark,
          },
        ],
      },
      hard_used_percent_quota: {
        label: 'Hard Used %',
        metrics: [
          {
            ...storageMetrics.hard_logical_capacity_used_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            label: 'Logical',
          },
          {
            ...storageMetrics.hard_physical_capacity_used_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 1,
            label: 'Physical',
          },
        ],
      },
      soft_used_percent_quota: {
        label: 'Soft Used %',
        metrics: [
          {
            ...storageMetrics.soft_logical_capacity_used_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            label: 'Logical',
          },
          {
            ...storageMetrics.soft_physical_capacity_used_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 1,
            label: 'Physical',
          },
        ],
      },
      advisory_used_percent_quota: {
        label: 'Advisory Used %',
        metrics: [
          {
            ...storageMetrics.advisory_logical_capacity_used_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            label: 'Logical',
          },
          {
            ...storageMetrics.advisory_physical_capacity_used_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 1,
            label: 'Physical',
          },
        ],
      },
    },
    cache: {
      cache_hit: {
        label: 'Cache Hit',
        metrics: [
          {
            ...storageMetrics.r_cache_hit,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.w_cache_hit,
            type: CHART_TYPE.line,
            stacked: false,
            order: 1,
          },
        ],
      },
      cache_dirty: {
        label: 'Cache Dirty Data',
        metrics: [
          {
            ...storageMetrics.cache_dirty,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cache_hits_misses_sec: {
        label: 'Cache',
        metrics: [
          {
            ...storageMetrics.r_cache_hit_sec,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.w_cache_hit_sec,
            type: CHART_TYPE.line,
            stacked: false,
            order: 1,
          },
          {
            ...storageMetrics.r_cache_miss_sec,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
          },
          {
            ...storageMetrics.w_cache_miss_sec,
            type: CHART_TYPE.line,
            stacked: false,
            order: 3,
          },
        ],
      },
      r_cache_hit: {
        label: 'Read Cache Hit',
        metrics: [
          {
            ...storageMetrics.r_cache_hit,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      w_cache_hit: {
        label: 'Write Cache Hit',
        metrics: [
          {
            ...storageMetrics.w_cache_hit,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      r_cache_hit_io: {
        label: 'Read Cache Hit IO',
        metrics: [
          {
            ...storageMetrics.r_cache_hit_io,
            type: CHART_TYPE.line,
            stacked: true,
            order: 0,
          },
        ],
      },
      w_cache_hit_io: {
        label: 'Write Cache Hit IO',
        metrics: [
          {
            ...storageMetrics.w_cache_hit_io,
            type: CHART_TYPE.line,
            stacked: true,
            order: 0,
          },
        ],
      },
      cache_usage_total: {
        label: 'Cache Usage',
        metrics: [
          {
            ...storageMetrics.cache_usage,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cache_usage: {
        label: 'Cache Usage',
        metrics: [
          {
            ...storageMetrics.r_cache_usage,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.w_cache_usage,
            type: CHART_TYPE.line,
            stacked: false,
            order: 1,
          },
        ],
      },
      read_usage: {
        label: 'Read Cache Usage',
        metrics: [
          {
            ...storageMetrics.r_cache_usage,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      write_usage: {
        label: 'Write Cache Usage',
        metrics: [
          {
            ...storageMetrics.w_cache_usage,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cfc_dirty: {
        label: 'CFC Dirty',
        metrics: [
          {
            ...storageMetrics.cfc_dirty,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      del_ack: {
        label: 'Del Ack',
        metrics: [
          {
            ...storageMetrics.del_ack,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      write_pending: {
        label: 'Write Pending',
        metrics: [
          {
            ...storageMetrics.write_pending_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cache_usage_percent: {
        label: 'Cache Usage',
        metrics: [
          {
            ...storageMetrics.cache_usage_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      r_cache_usage_percent: {
        label: 'Cache Read Usage',
        metrics: [
          {
            ...storageMetrics.r_cache_usage_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      w_cache_usage_percent: {
        label: 'Cache Write Usage',
        metrics: [
          {
            ...storageMetrics.w_cache_usage_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      hit: {
        label: 'Cache hit',
        metrics: [
          {
            ...storageMetrics.cache_hit,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      miss: {
        label: 'Cache miss',
        metrics: [
          {
            ...storageMetrics.cache_miss,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      keystone_hit: {
        label: 'Keystone hit',
        metrics: [
          {
            ...storageMetrics.cache_hit_k,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      keystone_miss: {
        label: 'Keystone miss',
        metrics: [
          {
            ...storageMetrics.cache_miss_k,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cache_size: {
        label: 'Cache Size',
        metrics: [
          {
            ...storageMetrics.cache_size,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cache_hit_ratio: {
        label: 'Cache Hit Ratio',
        metrics: [
          {
            ...storageMetrics.cache_hit_ratio,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cache_prefetch_hit: {
        label: 'Cache Preetch Hit',
        metrics: [
          {
            ...storageMetrics.cache_prefetch_hit,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cache_prefetch_miss: {
        label: 'Cache Preetch Miss',
        metrics: [
          {
            ...storageMetrics.cache_prefetch_miss,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cache_l2_read: {
        label: 'L2 Cache Read ',
        metrics: [
          {
            ...storageMetrics.cache_l2_read,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cache_l2_write: {
        label: 'L2 Cache write ',
        metrics: [
          {
            ...storageMetrics.cache_l2_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cache_l2_size: {
        label: 'L2 Cache Size ',
        metrics: [
          {
            ...storageMetrics.cache_l2_size,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      data: {
        label: 'Data Access',
        metrics: [
          {
            ...storageMetrics.cache_hit,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.cache_miss,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      data_prefetch: {
        label: 'Prefetch Data Access',
        metrics: [
          {
            ...storageMetrics.cache_prefetch_hit,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.cache_prefetch_miss,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cache_l2_data: {
        label: 'L2 Cache Data',
        metrics: [
          {
            ...storageMetrics.cache_l2_read,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.cache_l2_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },

    },
    cpu: {
      cpu_system: {
        label: 'System',
        metrics: [
          {
            ...storageMetrics.cpu_system,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cpu_idle: {
        label: 'Idle',
        metrics: [
          {
            ...storageMetrics.cpu_idle,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cpu_user: {
        label: 'User',
        metrics: [
          {
            ...storageMetrics.cpu_user,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cpu_interrupt: {
        label: 'Interrupt',
        metrics: [
          {
            ...storageMetrics.cpu_interrupt,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cpu_nice: {
        label: 'Interrupt',
        metrics: [
          {
            ...storageMetrics.cpu_nice,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cpu_compress: {
        label: 'Compress',
        metrics: [
          {
            ...storageMetrics.cpu_compress,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      utilization: {
        label: 'Utilization',
        metrics: [
          {
            ...storageMetrics.utilization,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      sum_sys: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.cpu_system,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.cpu_user,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
            color: Color.palette.yellow,

          },
          {
            ...storageMetrics.cpu_idle,
            type: CHART_TYPE.area,
            stacked: true,
            order: 2,
            color: Color.palette.blue,
          },
        ],
      },
      sum_cpu_system_user: {
        label: 'CPU Total',
        metrics: [
          {
            ...storageMetrics.cpu_system,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.cpu_user,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
          }
        ],
      },
      sum_cpu: {
        label: 'CPU',
        metrics: [
          {
            ...storageMetrics.cpu_system,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
            // test
            color: Color.palette.gray,
          },
          {
            ...storageMetrics.cpu_user,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
            color: Color.palette.yellow,
          },
          {
            ...storageMetrics.cpu_wait,
            type: CHART_TYPE.area,
            stacked: true,
            order: 2,
            color: Color.palette.blue,
          },
          {
            ...storageMetrics.cpu_other,
            type: CHART_TYPE.area,
            stacked: true,
            order: 3,
            color: Color.palette.green,
          },
        ],
      },
      //cpu_load: {
      //  label: 'CPU Load',
      //  metrics: [
      //    {
      //      ...this.metrics.cpu_load,
      //      type: CHART_TYPE.line,
      //      stacked: false,
      //      order: 0,
      //    },
      //  ],
      //},
      sum_cpu_truenas: {
        label: 'CPU',
        metrics: [
          {
            ...storageMetrics.cpu_system,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
            color: Color.palette.red,
          },
          {
            ...storageMetrics.cpu_user,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
            color: Color.palette.blue,
          },
          {
            ...storageMetrics.cpu_nice,
            type: CHART_TYPE.area,
            stacked: true,
            order: 2,
            color: Color.palette.green,
          },
          {
            ...storageMetrics.cpu_interrupt,
            type: CHART_TYPE.area,
            stacked: true,
            order: 3,
            color: Color.palette.greenDark,
          },
        ],
      },
      cpu_gpfs: {
        label: 'CPU',
        metrics: [
          {
            ...storageMetrics.cpu_system,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.palette.blue,
          },
          {
            ...storageMetrics.cpu_user,
            type: CHART_TYPE.line,
            stacked: false,
            order: 1,
            color: Color.palette.red,
          },
          {
            ...storageMetrics.cpu_nice,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
            color: Color.palette.greenDark,
          },
          {
            ...storageMetrics.cpu_idle,
            type: CHART_TYPE.line,
            stacked: false,
            order: 3,
            color: Color.palette.orange,
          },
          {
            ...storageMetrics.cpu_hiq,
            type: CHART_TYPE.line,
            stacked: false,
            order: 4,
            color: Color.palette.gray,
          },
          {
            ...storageMetrics.cpu_iowait,
            type: CHART_TYPE.line,
            stacked: false,
            order: 5,
            color: Color.palette.green,
          },
          {
            ...storageMetrics.cpu_siq,
            type: CHART_TYPE.line,
            stacked: false,
            order: 6,
            color: Color.palette.purpleDark,
          },
          {
            ...storageMetrics.cpu_steal,
            type: CHART_TYPE.line,
            stacked: false,
            order: 7,
            color: Color.palette.khaki,
          },
        ]
      },
      cpu_load_1m: {
        label: 'CPU load 1m',
        metrics: [
          {
            ...storageMetrics.cpu_load_1m,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.palette.red,
          },
        ]
      },
      cpu_load_5m: {
        label: 'CPU load 5m',
        metrics: [
          {
            ...storageMetrics.cpu_load_5m,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.palette.red,
          },
        ]
      },
      cpu_busy: {
        label: 'Busy',
        metrics: [
          {
            ...storageMetrics.cpu_busy,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cpu_mfb_load: {
        label: 'CPU MFB Load',
        metrics: [
          {
            ...storageMetrics.cpu_mfb_load,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cpu_mmb_load: {
        label: 'CPU MMB Load',
        metrics: [
          {
            ...storageMetrics.cpu_mmb_load,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    memory: {
      sum_memory_system: {
        label: 'System Memory',
        metrics: [
          {
            ...storageMetrics.system_memory_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.system_memory_used,
            type: CHART_TYPE.area,
            stacked: false,
            order: 1,
          },
        ],
      },
      sum_memory_onheap: {
        label: 'On-heap Memory',
        metrics: [
          {
            ...storageMetrics.onheap_memory_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.onheap_memory_used,
            type: CHART_TYPE.area,
            stacked: false,
            order: 1,
          },
        ],
      },
      sum_memory_offheap: {
        label: 'Off-heap Memory',
        metrics: [
          {
            ...storageMetrics.offheap_memory_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.offheap_memory_used,
            type: CHART_TYPE.area,
            stacked: false,
            order: 1,
          },
        ],
      },
      memory: {
        label: 'Memory Used %',
        metrics: [
          {
            ...storageMetrics.memory_used_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            minY: [100]
          },
        ],
      },
      sum_memory: {
        label: 'Memory',
        metrics: [
          {
            ...storageMetrics.memory_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.memory_free,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
          },
        ],
      },
      sum_memory_truenas: {
        label: 'Memory',
        metrics: [
          {
            ...storageMetrics.memory_wired,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.memory_active,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.memory_inactive,
            type: CHART_TYPE.area,
            stacked: true,
            order: 2,
          },
          {
            ...storageMetrics.memory_cache,
            type: CHART_TYPE.area,
            stacked: true,
            order: 3,
          },
          {
            ...storageMetrics.memory_laundry,
            type: CHART_TYPE.area,
            stacked: true,
            order: 4,
          },
          {
            ...storageMetrics.memory_free,
            type: CHART_TYPE.area,
            stacked: true,
            order: 5,
          },
          {
            ...storageMetrics.memory_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 6,
          },
        ],
      },
      sum_memory_gpfs: {
        label: 'Memory',
        metrics: [
          {
            ...storageMetrics.memory_active,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.memory_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.memory_free,
            type: CHART_TYPE.area,
            stacked: true,
            order: 2,
          },
          {
            ...storageMetrics.memory_buffer,
            type: CHART_TYPE.area,
            stacked: true,
            order: 3,
          },
          {
            ...storageMetrics.memory_cached,
            type: CHART_TYPE.area,
            stacked: true,
            order: 4,
          },
        ],
      },
      sum_nvram_memory: {
        label: 'NVRAM Memory',
        metrics: [
          {
            ...storageMetrics.nvram_memory_used,
            type: CHART_TYPE.area,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.nvram_memory_free,
            type: CHART_TYPE.area,
            stacked: false,
            order: 1,
          },
        ],
      },
    },
    other: {
      crc: {
        label: 'CRC',
        metrics: [
          {
            ...storageMetrics.crc,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      b2b: {
        label: 'B2B',
        metrics: [
          {
            ...storageMetrics.b2b,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
          },
        ],
      },
      loss_sig: {
        label: 'Loss Signal',
        metrics: [
          {
            ...storageMetrics.loss_sig,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
          },
        ],
      },
      loss_sync: {
        label: 'Loss Sync',
        metrics: [
          {
            ...storageMetrics.loss_sync,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
          },
        ],
      },
      link_fail: {
        label: 'Link Failure',
        metrics: [
          {
            ...storageMetrics.link_fail,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
          },
        ],
      },
      buffer_error: {
        label: 'Buffer Error',
        metrics: [
          {
            ...storageMetrics.buffer_error,
            type: CHART_TYPE.line,
            aggregate: METRIC_AGGREGATE.items,
            stacked: false,
          },
        ],
      },
    },
    error: {
      total: {
        label: 'Error',
        metrics: [
          {
            ...storageMetrics.error_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      sum_error: {
        label: 'Error',
        metrics: [
          {
            ...storageMetrics.crc,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.buffer_zero_r,
            type: CHART_TYPE.line,
            stacked: false,
            order: 1,

          },
          {
            ...storageMetrics.buffer_zero_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,

          },
        ],
      },
      request_error_rate: {
        label: 'Error',
        metrics: [
          {
            ...storageMetrics.request_error_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      error_code_4xx: {
        label: 'Error 4xx',
        metrics: [
          {
            ...storageMetrics.error_code_4xx,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      error_code_5xx: {
        label: 'Error 5xx',
        metrics: [
          {
            ...storageMetrics.error_code_5xx,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    protocol: {
      nfs: {
        label: 'NFS',
        metrics: [
          {
            ...storageMetrics.nfs_ops_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs_data_rate: {
        label: 'NFS Data Total',
        metrics: [
          {
            ...storageMetrics.nfs_data_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs4: {
        label: 'NFS4',
        metrics: [
          {
            ...storageMetrics.nfs4_ops_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb_read_io: {
        label: 'SMB IO Read',
        metrics: [
          {
            ...storageMetrics.smb_read_io,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb_write_io: {
        label: 'SMB IO Write',
        metrics: [
          {
            ...storageMetrics.smb_write_io,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb_read: {
        label: 'SMB Data Read',
        metrics: [
          {
            ...storageMetrics.smb_read,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb_write: {
        label: 'SMB Data Write',
        metrics: [
          {
            ...storageMetrics.smb_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb_resp_t_r: {
        label: 'SMB Latency Read',
        metrics: [
          {
            ...storageMetrics.smb_resp_t_r,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb_resp_t_w: {
        label: 'SMB Latency Read',
        metrics: [
          {
            ...storageMetrics.smb_resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb1: {
        label: 'SMB1',
        metrics: [
          {
            ...storageMetrics.smb1_ops_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb2: {
        label: 'SMB2',
        metrics: [
          {
            ...storageMetrics.smb2_ops_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs_read_ops: {
        label: 'NFS Read Ops',
        metrics: [
          {
            ...storageMetrics.nfs_read_ops,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs_write_ops: {
        label: 'NFS Write Ops',
        metrics: [
          {
            ...storageMetrics.nfs_write_ops,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs_other_ops_rate: {
        label: 'NFS Other Ops',
        metrics: [
          {
            ...storageMetrics.nfs_other_ops_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs_read_io: {
        label: 'NFS IO Read',
        metrics: [
          {
            ...storageMetrics.nfs_read_io,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs_write_io: {
        label: 'NFS IO Write',
        metrics: [
          {
            ...storageMetrics.nfs_write_io,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs_read: {
        label: 'NFS Read Data',
        metrics: [
          {
            ...storageMetrics.nfs_read,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs_write: {
        label: 'NFS Write Data',
        metrics: [
          {
            ...storageMetrics.nfs_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs_resp_t: {
        label: 'NFS Total Latency',
        metrics: [
          {
            ...storageMetrics.nfs_resp_t,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs_resp_t_r: {
        label: 'NFS Read Latency',
        metrics: [
          {
            ...storageMetrics.nfs_resp_t_r,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      nfs_resp_t_w: {
        label: 'NFS Write Latency',
        metrics: [
          {
            ...storageMetrics.nfs_resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cifs_ops_rate: {
        label: 'CIFS Total Ops',
        metrics: [
          {
            ...storageMetrics.cifs_ops_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cifs_read_ops: {
        label: 'CIFS Read Ops',
        metrics: [
          {
            ...storageMetrics.cifs_read_ops,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cifs_write_ops: {
        label: 'CIFS Write Ops',
        metrics: [
          {
            ...storageMetrics.cifs_write_ops,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cifs_other_ops_rate: {
        label: 'CIFS Other Ops',
        metrics: [
          {
            ...storageMetrics.cifs_other_ops_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cifs_data_rate: {
        label: 'CIFS Data Total',
        metrics: [
          {
            ...storageMetrics.cifs_data_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cifs_read: {
        label: 'CIFS Read Data',
        metrics: [
          {
            ...storageMetrics.cifs_read,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cifs_write: {
        label: 'CIFS Write Data',
        metrics: [
          {
            ...storageMetrics.cifs_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cifs_resp_t: {
        label: 'CIFS Total Latency',
        metrics: [
          {
            ...storageMetrics.cifs_resp_t,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cifs_resp_t_r: {
        label: 'CIFS Read Latency',
        metrics: [
          {
            ...storageMetrics.cifs_resp_t_r,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      cifs_resp_t_w: {
        label: 'CIFS Write Latency',
        metrics: [
          {
            ...storageMetrics.cifs_resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      fs_data_rate: {
        label: 'FS Data Total',
        metrics: [
          {
            ...storageMetrics.fs_data_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      fs_read: {
        label: 'FS Read Data',
        metrics: [
          {
            ...storageMetrics.fs_read,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      fs_write: {
        label: 'FS Write Data',
        metrics: [
          {
            ...storageMetrics.fs_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      smb_ops_rate: {
        label: 'SMB',
        metrics: [
          {
            ...storageMetrics.smb_ops_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    block_size: {
      block_size: {
        label: 'Block Size',
        metrics: [
          {
            ...storageMetrics.block_size,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.metric.read
          },
        ],
      },
      block_size_r: {
        label: 'Block Size Read',
        metrics: [
          {
            ...storageMetrics.block_size_r,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      block_size_w: {
        label: 'Block Size Write',
        metrics: [
          {
            ...storageMetrics.block_size_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      block_size_b: {
        label: 'Block Size back-end',
        metrics: [
          {
            ...storageMetrics.block_size_b,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.metric.read
          },
        ],
      },
      block_size_r_b: {
        label: 'Block Size Read back-end',
        metrics: [
          {
            ...storageMetrics.block_size_r_b,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      block_size_w_b: {
        label: 'Block Size Write back-end',
        metrics: [
          {
            ...storageMetrics.block_size_w_b,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    rebalance: {
      rebalance_rate: {
        label: 'Rebalance Rate',
        metrics: [
          {
            ...storageMetrics.rebalance_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      rebalance_pending: {
        label: 'Rebalance Pending Capacity',
        metrics: [
          {
            ...storageMetrics.rebalance_pending,
            type: CHART_TYPE.area,
            stacked: false,
            order: 0,
          },
        ],
      },
      balance_scanned: {
        label: 'Balance Scanned',
        metrics: [
          {
            ...storageMetrics.balance_scanned,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      balanced: {
        label: 'Balanced',
        metrics: [
          {
            ...storageMetrics.balanced,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    rebuild: {
      rebuild_rate: {
        label: 'Rebuild Rate',
        metrics: [
          {
            ...storageMetrics.rebuild_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      rebuild_pending: {
        label: 'Rebuild Pending Capacity',
        metrics: [
          {
            ...storageMetrics.rebuild_pending,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      rebuild_queue: {
        label: 'Rebuild Queue',
        metrics: [
          {
            ...storageMetrics.rebuild_queue,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      rebuild_writes_total: {
        label: 'Rebuild Writes Total',
        metrics: [
          {
            ...storageMetrics.rebuild_writes_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      rebuild_writes_in: {
        label: 'Rebuild Writes In',
        metrics: [
          {
            ...storageMetrics.rebuild_writes_in,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      rebuild_writes_out: {
        label: 'Rebuild Writes Out',
        metrics: [
          {
            ...storageMetrics.rebuild_writes_out,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      rebuild_deletes_total: {
        label: 'Rebuild Deletes Total',
        metrics: [
          {
            ...storageMetrics.rebuild_deletes_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      rebuild_deletes_in: {
        label: 'Rebuild Deletes In',
        metrics: [
          {
            ...storageMetrics.rebuild_deletes_in,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      rebuild_deletes_out: {
        label: 'Rebuild Deletes Out',
        metrics: [
          {
            ...storageMetrics.rebuild_deletes_out,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      rebuild_bytes_total: {
        label: 'Rebuild Bytes Total',
        metrics: [
          {
            ...storageMetrics.rebuild_bytes_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      rebuild_bytes_in: {
        label: 'Rebuild Bytes In',
        metrics: [
          {
            ...storageMetrics.rebuild_bytes_in,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      rebuild_bytes_out: {
        label: 'Rebuild Bytes Out',
        metrics: [
          {
            ...storageMetrics.rebuild_bytes_out,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      rebuild_scanned: {
        label: 'Rebuild Scanned',
        metrics: [
          {
            ...storageMetrics.rebuild_scanned,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      rebuild: {
        label: 'Rebuilt',
        metrics: [
          {
            ...storageMetrics.rebuild,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      repair_scanned: {
        label: 'Repair Scanned',
        metrics: [
          {
            ...storageMetrics.repair_scanned,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      repaired: {
        label: 'Repaired',
        metrics: [
          {
            ...storageMetrics.repaired,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      purge_scanned: {
        label: 'Purge Scanned',
        metrics: [
          {
            ...storageMetrics.purge_scanned,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    housekeep: {
      // housekeep_status: {
      //   label: 'Status',
      //   metrics: [
      //     {
      //       ...this.metrics.housekeep_status,
      //       type: CHART_TYPE.line,
      //       stacked: false,
      //       order: 0,
      //     },
      //   ],
      // },
      housekeep_pend_data: {
        label: 'Pending Data',
        metrics: [
          {
            ...storageMetrics.housekeep_pend_data,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    job: {
      copy_job_read: {
        label: 'Read Copy Job',
        metrics: [
          {
            ...storageMetrics.copy_job_read,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      copy_job_write: {
        label: 'Write Copy Job',
        metrics: [
          {
            ...storageMetrics.copy_job_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      data_job_read: {
        label: 'Read Data Job',
        metrics: [
          {
            ...storageMetrics.data_job_read,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      data_job_write: {
        label: 'Write Data Job',
        metrics: [
          {
            ...storageMetrics.data_job_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      stream_job_rate: {
        label: 'Stream Job Rate',
        metrics: [
          {
            ...storageMetrics.stream_job_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      logical_copy_job_read: {
        label: 'Logical Copy Read',
        metrics: [
          {
            ...storageMetrics.logical_copy_job_read,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      logical_copy_job_write: {
        label: 'Logical Copy Write',
        metrics: [
          {
            ...storageMetrics.logical_copy_job_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      logical_data_job_read: {
        label: 'Logical Data Read',
        metrics: [
          {
            ...storageMetrics.logical_data_job_read,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      logical_data_job_write: {
        label: 'Logical Data Write',
        metrics: [
          {
            ...storageMetrics.logical_data_job_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    replication: {
      total: {
        label: 'Replication Rate',
        metrics: [
          {
            ...storageMetrics.replication_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      read_replication: {
        label: 'Read Reaplication',
        metrics: [
          {
            ...storageMetrics.read_replication,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      write_replication: {
        label: 'Write Replication',
        metrics: [
          {
            ...storageMetrics.write_replication,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      stream_write_replication: {
        label: 'Stream Write Replication',
        metrics: [
          {
            ...storageMetrics.stream_write_replication,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      stream_read_replication: {
        label: 'Stream Read Replication',
        metrics: [
          {
            ...storageMetrics.stream_read_replication,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      replication_total: {
        label: 'Replication Total',
        metrics: [
          {
            ...storageMetrics.replication_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      replication_in: {
        label: 'Replication In',
        metrics: [
          {
            ...storageMetrics.replication_in,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      replication_out: {
        label: 'Replication Out',
        metrics: [
          {
            ...storageMetrics.replication_out,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      replication_lag: {
        label: 'Replication Lag',
        metrics: [
          {
            ...storageMetrics.replication_lag,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      replication_out_io: {
        label: 'Replication IO Out',
        metrics: [
          {
            ...storageMetrics.replication_out_io,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      replication_cycle_time: {
        label: 'Replication Cycle Time',
        metrics: [
          {
            ...storageMetrics.replication_cycle_time,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      replication_resp_t: {
        label: 'Replication Latency',
        metrics: [
          {
            ...storageMetrics.replication_resp_t,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      replication_pending: {
        label: 'Write Pending',
        metrics: [
          {
            ...storageMetrics.replication_pending,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    network: {
      network_rate: {
        label: 'Net',
        metrics: [
          {
            ...storageMetrics.network_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      network_rx: {
        label: 'Net In',
        metrics: [
          {
            ...storageMetrics.network_rx,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      network_tx: {
        label: 'Net Out',
        metrics: [
          {
            ...storageMetrics.network_tx,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      network_rate_b: {
        label: 'Net BE',
        metrics: [
          {
            ...storageMetrics.network_rate_b,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      network_rx_b: {
        label: 'Net In BE',
        metrics: [
          {
            ...storageMetrics.network_rx_b,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      network_tx_b: {
        label: 'Net Out BE',
        metrics: [
          {
            ...storageMetrics.network_tx_b,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      packet_rate: {
        label: 'Packet Rate',
        metrics: [
          {
            ...storageMetrics.packet_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      read_packet: {
        label: 'Packet Read',
        metrics: [
          {
            ...storageMetrics.read_packet,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      write_packet: {
        label: 'Packet Write',
        metrics: [
          {
            ...storageMetrics.write_packet,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      read_error: {
        label: 'Error Read',
        metrics: [
          {
            ...storageMetrics.read_error,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      write_error: {
        label: 'Error Write',
        metrics: [
          {
            ...storageMetrics.write_error,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      error_rate: {
        label: 'Error Rate',
        metrics: [
          {
            ...storageMetrics.error_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      read_drop: {
        label: 'Drop Read',
        metrics: [
          {
            ...storageMetrics.read_drop,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      write_drop: {
        label: 'Drop Write',
        metrics: [
          {
            ...storageMetrics.write_drop,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      drop_rate: {
        label: 'Drop Rate',
        metrics: [
          {
            ...storageMetrics.drop_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      tcp_timeouts: {
        label: 'TCP Timeouts',
        metrics: [
          {
            ...storageMetrics.tcp_timeouts,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      error_packet_rate: {
        label: 'Error',
        metrics: [
          {
            ...storageMetrics.error_packet_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      error_packet_rx: {
        label: 'Error Rx',
        metrics: [
          {
            ...storageMetrics.error_packet_rx,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      error_packet_tx: {
        label: 'Error Tx',
        metrics: [
          {
            ...storageMetrics.error_packet_tx,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      drop_packet_rx: {
        label: 'Drop Rx',
        metrics: [
          {
            ...storageMetrics.drop_packet_rx,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      drop_packet_tx: {
        label: 'Drop Tx',
        metrics: [
          {
            ...storageMetrics.drop_packet_rx,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      drop_packet_rate: {
        label: 'Drop',
        metrics: [
          {
            ...storageMetrics.drop_packet_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    clean: {
      total: {
        label: 'Phase',
        metrics: [
          {
            ...storageMetrics.phase,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    net: {
      total: {
        label: 'Net',
        metrics: [
          {
            ...storageMetrics.net_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      read: {
        label: 'Net Read',
        metrics: [
          {
            ...storageMetrics.read_net,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      write: {
        label: 'Net Write',
        metrics: [
          {
            ...storageMetrics.write_net,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    bound: {
      outbound_pre_comp: {
        label: 'Outbound Pre Comp',
        metrics: [
          {
            ...storageMetrics.outbound_pre_comp,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      inbound_pre_comp: {
        label: 'Inbound Pre Comp',
        metrics: [
          {
            ...storageMetrics.inbound_pre_comp,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      outbound_net: {
        label: 'Outbound Net',
        metrics: [
          {
            ...storageMetrics.outbound_net,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      inbound_net: {
        label: 'Inbound Net',
        metrics: [
          {
            ...storageMetrics.inbound_net,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      free: {
        label: 'Free',
        metrics: [
          {
            ...storageMetrics.memory_free,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    os: {
      os_total: {
        label: 'OS Total',
        metrics: [
          {
            ...storageMetrics.os_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      os_r: {
        label: 'OS Read',
        metrics: [
          {
            ...storageMetrics.os_r,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      os_w: {
        label: 'OS Write',
        metrics: [
          {
            ...storageMetrics.os_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    temperature: {
      temperature: {
        label: 'Temperature',
        metrics: [
          {
            ...storageMetrics.temperature,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    queue: {
      queue_length: {
        label: 'Queue Length',
        metrics: [
          {
            ...storageMetrics.queue_length,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    object: {
      total: {
        label: 'Object',
        metrics: [
          {
            ...storageMetrics.object_total,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          }
        ]
      },
      created: {
        label: 'Created',
        metrics: [
          {
            ...storageMetrics.object_created,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          }
        ]
      },
      deleted: {
        label: 'Deleted',
        metrics: [
          {
            ...storageMetrics.object_deleted,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          }
        ]
      },
    },
    quota: {
      soft_quota: {
        label: 'Soft Quota',
        metrics: [
          {
            ...storageMetrics.soft_quota,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      hard_quota: {
        label: 'Hard Quota',
        metrics: [
          {
            ...storageMetrics.hard_quota,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    delta: {
      delta_size: {
        label: 'Delta Size',
        metrics: [
          {
            ...storageMetrics.delta_size,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          }
        ]
      },
    },
    size: {
      size: {
        label: 'Size',
        metrics: [
          {
            ...storageMetrics.size,
            type: CHART_TYPE.area,
            color: Color.palette.totalRed,
            stacked: true,
            order: 0,

          },
          {
            ...storageMetrics.hard_quota,
            type: CHART_TYPE.line,
            color: Color.palette.black,
            stacked: false,
            order: 2,
          },
          {
            ...storageMetrics.soft_quota,
            type: CHART_TYPE.line,
            color: Color.palette.gray,
            stacked: false,
            order: 1,
          },
        ]
      },
    },
    swap: {
      swap_out: {
        label: 'Swap Out',
        metrics: [
          {
            ...storageMetrics.swap_out,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          }
        ]
      },
      swap_total: {
        label: 'Swap',
        metrics: [
          {
            ...storageMetrics.swap_used,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.swap_free,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
          },
        ],
      },
    },
    lun: {
      lun_data_rate: {
        label: 'LUN Data',
        metrics: [
          {
            ...storageMetrics.lun_data_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      lun_read: {
        label: 'LUN Read',
        metrics: [
          {
            ...storageMetrics.lun_read,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      lun_write: {
        label: 'LUN Write',
        metrics: [
          {
            ...storageMetrics.lun_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      lun_utilization: {
        label: 'LUN Util',
        metrics: [
          {
            ...storageMetrics.lun_utilization,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    count: {
      total: {
        label: 'Total',
        metrics: [
          {
            ...storageMetrics.get,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.submit,
            type: CHART_TYPE.line,
            stacked: false,
            order: 1,
          },
          {
            ...storageMetrics.sync,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
          }
        ],
      },
      request: {
        label: 'Request',
        metrics: [
          {
            ...storageMetrics.request,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      request_forward: {
        label: 'Request forward',
        metrics: [
          {
            ...storageMetrics.forward_req,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      request_client: {
        label: 'Request client',
        metrics: [
          {
            ...storageMetrics.client_req,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      request_failed: {
        label: 'Request failed',
        metrics: [
          {
            ...storageMetrics.failed_req,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      get: {
        label: 'Get',
        metrics: [
          {
            ...storageMetrics.get,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      get_size: {
        label: 'Get size',
        metrics: [
          {
            ...storageMetrics.get_size,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      put: {
        label: 'Put',
        metrics: [
          {
            ...storageMetrics.put,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      put_size: {
        label: 'Put size',
        metrics: [
          {
            ...storageMetrics.put_size,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      get_request_rate: {
        label: 'GET Request',
        metrics: [
          {
            ...storageMetrics.get_request_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      post_request_rate: {
        label: 'POST Request',
        metrics: [
          {
            ...storageMetrics.post_request_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      unknown_request_rate: {
        label: 'Unknown Request',
        metrics: [
          {
            ...storageMetrics.unknown_request_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      request_rate: {
        label: 'Request Rate',
        metrics: [
          {
            ...storageMetrics.request_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      sum_directory: {
        label: 'Directory',
        metrics: [
          {
            ...storageMetrics.commit,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.merge,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.fetch,
            type: CHART_TYPE.area,
            stacked: true,
            order: 2,
          },
          {
            ...storageMetrics.split,
            type: CHART_TYPE.area,
            stacked: true,
            order: 3,
          },
        ],
      },
      sum_inodes: {
        label: 'Inodes',
        metrics: [
          {
            ...storageMetrics.inodes_pinned,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.inodes_free,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
          },
          {
            ...storageMetrics.inodes_exported,
            type: CHART_TYPE.area,
            stacked: true,
            order: 2,
          },
        ],
      },
      inodes: {
        label: 'Inodes count',
        metrics: [
          {
            ...storageMetrics.inodes_max,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
          {
            ...storageMetrics.inodes,
            type: CHART_TYPE.line,
            stacked: false,
            order: 1,
          },
        ],
      },
      inodes_gpfs: {
        label: 'Inodes count',
        metrics: [
          {
            ...storageMetrics.inodes_max,
            type: CHART_TYPE.line,
            stacked: false,
            order: 2,
          },
          {
            ...storageMetrics.inodes_allocated,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
          {
            ...storageMetrics.inodes_free,
            type: CHART_TYPE.area,
            stacked: true,
            order: 1,
          },
        ],
      },
      caps: {
        label: 'Inodes caps',
        metrics: [
          {
            ...storageMetrics.inodes_with_caps,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      submit: {
        label: 'Submit',
        metrics: [
          {
            ...storageMetrics.submit,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      sync: {
        label: 'Sync',
        metrics: [
          {
            ...storageMetrics.sync,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      pgoup: {
        label: 'Placement groups',
        metrics: [
          {
            ...storageMetrics.pgroup,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      stale: {
        label: 'Pg state',
        metrics: [
          {
            ...storageMetrics.stale,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      pg: {
        label: 'Placement group',
        metrics: [
          {
            ...storageMetrics.numpg,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      }
    },
    pprc: {
      pprc_io_rate: {
        label: 'PPRC IO Total',
        metrics: [
          {
            ...storageMetrics.pprc_io_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      pprc_read_io: {
        label: 'PPRC IO Read',
        metrics: [
          {
            ...storageMetrics.pprc_read_io,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      pprc_write_io: {
        label: 'PPRC IO Write',
        metrics: [
          {
            ...storageMetrics.pprc_write_io,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      pprc_data_rate: {
        label: 'PPRC Data Total',
        metrics: [
          {
            ...storageMetrics.pprc_data_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      pprc_data_read: {
        label: 'PPRC Data Read',
        metrics: [
          {
            ...storageMetrics.pprc_data_read,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      pprc_data_write: {
        label: 'PPRC Data Write',
        metrics: [
          {
            ...storageMetrics.pprc_data_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      pprc_resp_t: {
        label: 'PPRC Latency Total',
        metrics: [
          {
            ...storageMetrics.pprc_resp_t,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      pprc_resp_t_r: {
        label: 'PPRC Latency Read',
        metrics: [
          {
            ...storageMetrics.pprc_resp_t_r,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      pprc_resp_t_w: {
        label: 'PPRC Latency Write',
        metrics: [
          {
            ...storageMetrics.pprc_resp_t_w,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    sfp: {
      sfp_power_rx: {
        label: 'SFP Power Rx',
        metrics: [
          {
            ...storageMetrics.sfp_power_rx,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      sfp_power_tx: {
        label: 'SFP Power Tx',
        metrics: [
          {
            ...storageMetrics.sfp_power_tx,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    disk: {
      disk_busy: {
        label: 'Busy',
        metrics: [
          {
            ...storageMetrics.disk_busy,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      disk_queue: {
        label: 'Queue',
        metrics: [
          {
            ...storageMetrics.disk_queue,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      disk_read: {
        label: 'Disk Read',
        metrics: [
          {
            ...storageMetrics.disk_read,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      disk_write: {
        label: 'Disk Write',
        metrics: [
          {
            ...storageMetrics.disk_write,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      disk_data_rate: {
        label: 'Disk Data',
        metrics: [
          {
            ...storageMetrics.disk_data_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      disk_write_io: {
        label: 'Disk IO Write',
        metrics: [
          {
            ...storageMetrics.disk_write_io,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      disk_read_io: {
        label: 'Disk IO Read',
        metrics: [
          {
            ...storageMetrics.disk_read_io,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      disk_io_rate: {
        label: 'Disk IO',
        metrics: [
          {
            ...storageMetrics.disk_io_rate,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0
          }
        ],
      },
    }
  },
};
