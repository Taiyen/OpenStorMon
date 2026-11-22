import { CHART_TYPE, METRIC_AGGREGATE } from '@const/pageResponse.constants';
import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { Color } from '@const/color.constants';
import { metricTypes } from '../../Definitions';
import { IStorageSubsystem } from './common/types';
import { storageDefaultConfiguration } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { defaultOverview } from './common/shared';

export const exagrid: ITechnologyHwType<IStorageSubsystem> = {
  label: 'ExaGrid Backup',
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
      configuration: {
        ...storageDefaultConfiguration,
      },
      metrics: {
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        memory_total: storageMetrics.memory_total,
        memory_used: storageMetrics.memory_used,
        memory_cached: storageMetrics.memory_cached,
        memory_buffer: storageMetrics.memory_buffer,
        memory_free: storageMetrics.memory_free,
        capacity_total: storageMetrics.capacity_total,
        capacity_used: storageMetrics.capacity_used,
        capacity_used_percent: storageMetrics.capacity_used_percent,
        capacity_free: storageMetrics.capacity_free,
      },
      overview: {
        ...defaultOverview,
        sections: {
          ...defaultOverview.sections,
          healthStatus: true,
          capacity: true,
          environment: ['server']
        },
        simpleGraphs: [
          { metric: 'data_rate', label: 'Data Rate' },
          { metric: 'read', label: 'Data Read' },
          { metric: 'write', label: 'Data Write' }
        ],
        performanceTable: {
          subsystem: 'server',
          metrics: ['data_rate', 'read', 'write']
        }
      },
      template: {
        label: 'ExaGrid Overview',
        graphs: [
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
            label: 'Servers Data', partialMetrics: [
              { metric: 'data_rate', type: CHART_TYPE.area, stacked: true, aggregate: METRIC_AGGREGATE.items }
            ],
            childSubsystem: 'server'
          }
        ]
      }
    },
    server: {
      label: "Server",
      totals: {},
      single: {},

      metrics: { // Add others
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        cpu_busy: storageMetrics.cpu_busy,
        memory_total: storageMetrics.memory_total,
        memory_used: storageMetrics.memory_used,
        memory_cached: storageMetrics.memory_cached,
        memory_buffer: storageMetrics.memory_buffer,
        memory_free: storageMetrics.memory_free,
        packet_rate: storageMetrics.packet_rate,
        read_packet: storageMetrics.read_packet,
        write_packet: storageMetrics.write_packet,
        capacity_total: storageMetrics.capacity_total,
        capacity_used: storageMetrics.capacity_used,
        capacity_used_percent: storageMetrics.capacity_used_percent,
        capacity_free: storageMetrics.capacity_free,
        retention_capacity_free: {
          ...metricTypes.capacity,
          metric: 'retention_capacity_free',
          label: 'Retention Space',
          color: Color.metric.total
        },
        landing_capacity_free: {
          ...metricTypes.capacity,
          metric: 'landing_capacity_free',
          label: 'Landing Space',
          color: Color.metric.free
        },
        all_retention_capacity_pending: {
          ...metricTypes.capacity,
          metric: 'all_retention_capacity_pending',
          label: 'Retention Space All Pending',
          color: Color.metric.free
        },
        replicas_retention_capacity_used: {
          ...metricTypes.capacity,
          metric: 'replicas_retention_capacity_used',
          label: ' Retention Space Replicas',
          color: Color.metric.used
        },
        prim_shares_retention_capacity_used: {
          ...metricTypes.capacity,
          metric: 'prim_shares_retention_capacity_used',
          label: 'Retention Space Primary Shares',
          color: Color.metric.total
        },
        deduplication_data_rate: {
          ...metricTypes.throughput,
          metric: 'deduplication_data_rate',
          label: 'Deduplication Data Rate',
          color: Color.metric.total
        },
        deduplication_capacity_pending: {
          ...metricTypes.capacity,
          metric: 'deduplication_capacity_pending',
          label: 'Deduplication Data Pending',
          color: Color.metric.used
        }

      },
    },
    ethport: {
      label: 'Port (ETH)',
      totals: {},
      single: {},
      metrics: {  // Add others
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        read_error: storageMetrics.read_error,
        write_error: storageMetrics.write_error,
        packet_rate: storageMetrics.packet_rate,
        read_packet: storageMetrics.read_packet,
        write_packet: storageMetrics.write_packet,
      }
    },
  },
};
