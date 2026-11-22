import { CHART_TYPE } from '@const/pageResponse.constants';
import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { Color } from '@const/color.constants';
import { IStorageSubsystem } from './common/types';
import { storageMetrics } from './common/metrics';
import { defaultOverview } from './common/shared';
import { storagePages } from './common/configurations';
import { storageTabs } from './common/tabs';

export const ecs: ITechnologyHwType<IStorageSubsystem> = {
  label: 'EMC ECS',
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
      configuration: {},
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
          healthStatus: true,
          capacity: true,
          environment: ['vdc', 'namespace', 'bucket']
        },
        performanceTable: {
          subsystem: 'vdc',
          metrics: ['tps_rate', 'read_tps', 'write_tps', 'data_rate', 'read', 'write', 'resp_t', 'resp_t_r', 'resp_t_w']
        }
      },
      template: {
        label: 'ECS Overview',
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
            label: 'Latency', partialMetrics: [
              { metric: 'resp_t_r', type: CHART_TYPE.line },
              { metric: 'resp_t_w', type: CHART_TYPE.line }
            ]
          },
          {
            label: 'Capacity', partialMetrics: [
              { metric: 'capacity_used', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.used },
              { metric: 'capacity_free', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.metric.data.capacity.free }
            ]
          }
        ]
      }
    },
    namespace: {
      label: 'Namespace',
      totals: {
        data: storagePages.totals.data,
        object: {
          label: 'Object',
          tabs: {
            ...storageTabs.totals.object
          }
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            ...storageTabs.totals.size,
            ...storageTabs.totals.delta,
          }
        },
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        ...storageTabs.single.object,
        ...storageTabs.single.size,
        ...storageTabs.single.delta,
      },
      metrics: {
        hard_quota: storageMetrics.hard_quota,
        size: storageMetrics.size,
        capacity_free: storageMetrics.capacity_free
      },
      prediction: {
        capacity: {
          free: 'capacity_free',
          used: 'size',
          total: 'hard_quota',
        }
      },
    },
    bucket: {
      label: 'Bucket',
      totals: {
        data: storagePages.totals.data,
        object: {
          label: 'Object',
          tabs: {
            ...storageTabs.totals.object
          }
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            ...storageTabs.totals.size,
            ...storageTabs.totals.delta,
          }
        },
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        ...storageTabs.single.object,
        ...storageTabs.single.size,
        ...storageTabs.single.delta,
      },
      metrics: {
        hard_quota: storageMetrics.hard_quota,
        size: storageMetrics.size,
        capacity_free: storageMetrics.capacity_free
      },
      prediction: {
        capacity: {
          free: 'capacity_free',
          used: 'size',
          total: 'hard_quota',
        },
      },
    },
    vdc: {
      label: "VDC",
      totals: {},
      single: {},
      overview: {
        sections: {
          healthStatus: true,
          capacity: true,
          environment: ['node']
        },
        simpleGraphs: [
          { metric: 'tps_rate', label: 'TPS' },
          { metric: 'read_tps', label: 'TPS Read' },
          { metric: 'write_tps', label: 'TPS Write' },
          { metric: 'data_rate', label: 'Data Rate' },
          { metric: 'read', label: 'Data Read' },
          { metric: 'write', label: 'Data Write' },
          { metric: 'resp_t', label: 'Latency' },
          { metric: 'resp_t_r', label: 'Latency Read' },
          { metric: 'resp_t_w', label: 'Latency Write' },
        ],
        performanceTable: {
          subsystem: 'node',
          metrics: ['tps_rate', 'read_tps', 'write_tps', 'data_rate', 'read', 'write', 'resp_t', 'resp_t_r', 'resp_t_w']
        }
      },
      metrics: {
        write: storageMetrics.write,
        read: storageMetrics.read,
        data_rate: storageMetrics.data_rate,
        cpu_system: storageMetrics.cpu_system,
        memory_used: storageMetrics.memory_used,
        memory_free: storageMetrics.memory_free,
        memory: storageMetrics.memory_used_percent,
        error_rate_tps: storageMetrics.error_rate_tps,
        write_tps: storageMetrics.write_tps,
        read_tps: storageMetrics.read_tps,
        tps_rate: storageMetrics.tps_rate,
        resp_t_w: storageMetrics.resp_t_w,
        resp_t_r: storageMetrics.resp_t_r,
        resp_t: storageMetrics.resp_t,
        network_tx: storageMetrics.network_tx,
        network_rx: storageMetrics.network_rx,
        network_rate: storageMetrics.network_rate,
        network_util_rx: storageMetrics.network_util_rx,
        network_util_tx: storageMetrics.network_util_tx,
        network_util: storageMetrics.network_util,
        capacity_free: storageMetrics.capacity_free,
        capacity_used: storageMetrics.capacity_used,
        capacity_total: storageMetrics.capacity_total,
        capacity_used_percent: storageMetrics.capacity_used_percent,
        disk_write: storageMetrics.disk_write,
        disk_read: storageMetrics.disk_read,
        disk_data_rate: storageMetrics.disk_data_rate,
        disk_geo_read: storageMetrics.disk_geo_read,
        disk_geo_write: storageMetrics.disk_geo_write,
        disk_geo_data_rate: storageMetrics.disk_geo_data_rate,
        disk_user_read: storageMetrics.disk_user_read,
        disk_user_write: storageMetrics.disk_user_write,
        disk_user_data_rate: storageMetrics.disk_user_data_rate,
      },
    },
    node: {
      label: "Node",
      totals: {},
      single: {},
      metrics: {
        write: storageMetrics.write,
        read: storageMetrics.read,
        data_rate: storageMetrics.data_rate,
        cpu_system: storageMetrics.cpu_system,
        memory_used: storageMetrics.memory_used,
        memory_free: storageMetrics.memory_free,
        memory: storageMetrics.memory_used_percent,
        error_rate_tps: storageMetrics.error_rate_tps,
        write_tps: storageMetrics.write_tps,
        read_tps: storageMetrics.read_tps,
        tps_rate: storageMetrics.tps_rate,
        resp_t_w: storageMetrics.resp_t_w,
        resp_t_r: storageMetrics.resp_t_r,
        resp_t: storageMetrics.resp_t,
        network_tx: storageMetrics.network_tx,
        network_rx: storageMetrics.network_rx,
        network_rate: storageMetrics.network_rate,
        network_util_rx: storageMetrics.network_util_rx,
        network_util_tx: storageMetrics.network_util_tx,
        network_util: storageMetrics.network_util,
        disk_write: storageMetrics.disk_write,
        disk_read: storageMetrics.disk_read,
        disk_data_rate: storageMetrics.disk_data_rate,
        disk_geo_read: storageMetrics.disk_geo_read,
        disk_geo_write: storageMetrics.disk_geo_write,
        disk_geo_data_rate: storageMetrics.disk_geo_data_rate,
        disk_user_read: storageMetrics.disk_user_read,
        disk_user_write: storageMetrics.disk_user_write,
        disk_user_data_rate: storageMetrics.disk_user_data_rate,
      }
    },
    replication_group: {
      label: "RG",
      totals: {
        data: storagePages.totals.data,
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
      },
      metrics: {
        write: storageMetrics.write,
        read: storageMetrics.read,
        data_rate: storageMetrics.data_rate,
      }
    },
    replication_group_link: {
      label: "RGL",
      totals: {},
      single: {},
      metrics: {
        write: storageMetrics.write,
        read: storageMetrics.read,
        data_rate: storageMetrics.data_rate,
      }
    },
  },
};
