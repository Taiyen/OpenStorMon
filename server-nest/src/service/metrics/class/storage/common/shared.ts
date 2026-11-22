import { CHART_TYPE, METRIC_AGGREGATE } from '@const/pageResponse.constants';
import { IOverviewDefinition, DashboardTemplate } from '@metrics/Classes';
import { Color } from '@const/color.constants';

export const defaultStorageTops = {
  'IO': ['read_io', 'write_io', 'io_rate'],
  'Data': ['read', 'write', 'data_rate'],
  'Latency': ['resp_t_r', 'resp_t_w', 'resp_t']
};

export const defaultTemplate: DashboardTemplate = {
  label: 'Storage Overview',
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
    },
    {
      label: 'Pools IO', partialMetrics: [
        { metric: 'io_rate', type: CHART_TYPE.area, stacked: true, aggregate: METRIC_AGGREGATE.items }
      ],
      childSubsystem: 'pool'
    },
    {
      label: 'Pools Data', partialMetrics: [
        { metric: 'data_rate', type: CHART_TYPE.area, stacked: true, aggregate: METRIC_AGGREGATE.items }
      ],
      childSubsystem: 'pool'
    },
    {
      label: 'Pools Latency', partialMetrics: [
        { metric: 'resp_t', type: CHART_TYPE.area, stacked: true }
      ],
      childSubsystem: 'pool'
    }
  ]
};

// Same shape as defaultTemplate - TrueNAS only carries its pool metrics with the backend
// (_b) suffix, so the child graphs cannot reuse the shared const. Shared by truenas (Core)
// and truenascale, which have an identical metric set.
export const truenasTemplate: DashboardTemplate = {
  label: 'TrueNAS Overview',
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
    },
    {
      label: 'Pools IO', partialMetrics: [
        { metric: 'io_rate_b', type: CHART_TYPE.area, stacked: true, aggregate: METRIC_AGGREGATE.items }
      ],
      childSubsystem: 'pool'
    },
    {
      label: 'Pools Data', partialMetrics: [
        { metric: 'data_rate_b', type: CHART_TYPE.area, stacked: true, aggregate: METRIC_AGGREGATE.items }
      ],
      childSubsystem: 'pool'
    },
    {
      label: 'Pools Latency', partialMetrics: [
        { metric: 'resp_t_b', type: CHART_TYPE.area, stacked: true }
      ],
      childSubsystem: 'pool'
    }
  ]
};

export const defaultNoLatencyTemplate: DashboardTemplate = {
  label: 'Storage Overview',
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
      label: 'Capacity', partialMetrics: [
        { metric: 'capacity_used', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.used },
        { metric: 'capacity_free', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.metric.data.capacity.free }
      ]
    },
    {
      label: 'Pools IO', partialMetrics: [
        { metric: 'io_rate', type: CHART_TYPE.area, stacked: true, aggregate: METRIC_AGGREGATE.items }
      ],
      childSubsystem: 'pool'
    },
    {
      label: 'Pools Data', partialMetrics: [
        { metric: 'data_rate', type: CHART_TYPE.area, stacked: true, aggregate: METRIC_AGGREGATE.items }
      ],
      childSubsystem: 'pool'
    }
  ]
};

export const defaultTotalsTemplate: DashboardTemplate = {
  label: 'Storage Overview',
  graphs: [
    {
      label: 'IO', partialMetrics: [
        { metric: 'io_rate', type: CHART_TYPE.line }
      ]
    },
    {
      label: 'Data', partialMetrics: [
        { metric: 'data_rate', type: CHART_TYPE.line }
      ]
    },
    {
      label: 'Latency', partialMetrics: [
        { metric: 'resp_t', type: CHART_TYPE.line }
      ]
    },
    {
      label: 'Capacity', partialMetrics: [
        { metric: 'capacity_used', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.used },
        { metric: 'capacity_free', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.metric.data.capacity.free }
      ]
    },
    {
      label: 'Pools IO', partialMetrics: [
        { metric: 'io_rate', type: CHART_TYPE.area, stacked: true, aggregate: METRIC_AGGREGATE.items }
      ],
      childSubsystem: 'pool'
    },
    {
      label: 'Pools Data', partialMetrics: [
        { metric: 'data_rate', type: CHART_TYPE.area, stacked: true, aggregate: METRIC_AGGREGATE.items }
      ],
      childSubsystem: 'pool'
    },
    {
      label: 'Pools Latency', partialMetrics: [
        { metric: 'resp_t', type: CHART_TYPE.area, stacked: true }
      ],
      childSubsystem: 'pool'
    }
  ]
};

// Data + Capacity + Pools Data — devices without IO counters at device level (isilon, storeonce)
export const storageDataTemplate: DashboardTemplate = {
  label: 'Storage Overview',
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
      label: 'Pools Data', partialMetrics: [
        { metric: 'data_rate', type: CHART_TYPE.area, stacked: true, aggregate: METRIC_AGGREGATE.items }
      ],
      childSubsystem: 'pool'
    }
  ]
};

// IO + Data + Capacity — devices without pool child graphs (oceanstornas, oceanstorpacificnas)
export const ioDataCapacityTemplate: DashboardTemplate = {
  label: 'Storage Overview',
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
      label: 'Capacity', partialMetrics: [
        { metric: 'capacity_used', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.used },
        { metric: 'capacity_free', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.metric.data.capacity.free }
      ]
    }
  ]
};

// Capacity only — devices with no performance metrics at device level (storagegrid, ibmcoss)
export const capacityOnlyTemplate: DashboardTemplate = {
  label: 'Storage Overview',
  graphs: [
    {
      label: 'Capacity', partialMetrics: [
        { metric: 'capacity_used', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.used },
        { metric: 'capacity_free', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.metric.data.capacity.free }
      ]
    }
  ]
};

export const defaultOverview: IOverviewDefinition = {
  sections: {
    configuration: {
      'System': { keys: ['model', 'version', 'serial', '<vendor>'] },
      'Network': { keys: ['ip_address'] }
    },
    healthStatus: true,
    capacity: true,
    environment: ['pool', 'volume'],
    tags: true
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
    subsystem: 'volume',
    metrics: ['io_rate', 'read_io', 'write_io', 'data_rate', 'read', 'write', 'resp_t', 'resp_t_r', 'resp_t_w']
  }
};
