import { Color } from '@const/color.constants';
import { metricTypes } from '@xormon/service/metrics/Definitions';
import { IMetrics } from '@xormon/service/metrics/class/Storage';
import { MPDefault } from '../../TabFactory';

const capacity = Color.metric.data.capacity;
const job = Color.veeam.job;

// ============================================================================
// COMMON METRICS
// ============================================================================

export const commonStorageMetrics = {
  capacity_used: {
    ...metricTypes.capacity,
    metric: 'capacity_used',
    label: 'Used Capacity',
    color: capacity.used,
  },
  capacity_free: {
    ...metricTypes.capacity,
    metric: 'capacity_free',
    label: 'Free Capacity',
    color: capacity.free,
  },
  capacity_total: {
    ...metricTypes.capacity,
    metric: 'capacity_total',
    label: 'Total Capacity',
    color: Color.metric.total,
  },
} satisfies IMetrics;

// ============================================================================
// DEVICE METRICS (for Totals page graphs)
// ============================================================================

export const deviceMetrics = {
  capacity_total: {
    ...metricTypes.capacity,
    metric: 'capacity_total',
    label: 'Total',
    longLabel: 'Total Capacity',
    color: Color.metric.total,
  },
  capacity_free: {
    ...metricTypes.capacity,
    metric: 'capacity_free',
    label: 'Free',
    longLabel: 'Free Capacity',
    color: capacity.free,
  },
  capacity_used: {
    ...metricTypes.capacity,
    metric: 'capacity_used',
    label: 'Used',
    longLabel: 'Used Capacity',
    color: capacity.used,
  },
  capacity_used_percent: {
    ...metricTypes.percent,
    metric: 'capacity_used_percent',
    label: 'Used',
    longLabel: 'Capacity Used Percent',
    color: Color.metric.available,
  },
  jobs_success: {
    ...metricTypes.jobs,
    metric: 'jobs_success',
    label: 'Success',
    longLabel: 'Jobs Success',
    color: job.success,
  },
  jobs_warning: {
    ...metricTypes.jobs,
    metric: 'jobs_warning',
    label: 'Warning',
    longLabel: 'Jobs Warning',
    color: job.warning,
  },
  jobs_fail: {
    ...metricTypes.jobs,
    metric: 'jobs_fail',
    label: 'Failed',
    longLabel: 'Jobs Failed',
    color: job.fail,
  },
  jobs_active: {
    ...metricTypes.jobs,
    metric: 'jobs_active',
    label: 'Active',
    longLabel: 'Jobs Active',
    color: job.active,
  },
  jobs_transferred: {
    ...metricTypes.transferred_bytes,
    metric: 'jobs_transferred',
    label: 'Transferred',
    longLabel: 'Transferred Data',
    color: job.transferred,
  },
} satisfies IMetrics;

// ============================================================================
// REPOSITORY METRICS
// ============================================================================

export const repositoryMetrics = {
  ...commonStorageMetrics,
  capacity_used_percent: {
    ...metricTypes.percent,
    metric: 'capacity_used_percent',
    label: 'Capacity Used',
    color: Color.metric.primary,
  },
} satisfies IMetrics;

// ============================================================================
// PROXY METRICS
// ============================================================================

export const proxyMetrics = {
  max_tasks_count: {
    ...metricTypes.load,
    metric: 'max_tasks_count',
    label: 'Max Tasks',
    color: Color.metric.total,
  },
  current_tasks_count: {
    ...metricTypes.load,
    metric: 'current_tasks_count',
    label: 'Current Tasks',
    color: Color.metric.available,
  },
  utilization_percent: {
    ...metricTypes.percent,
    metric: 'utilization_percent',
    label: 'Utilization %',
    color: Color.metric.primary,
  },
} satisfies IMetrics;

// ============================================================================
// JOB METRICS
// ============================================================================

// Job metrics - updated to match Swagger JobStateModel
// Note: average_duration removed (not in Swagger), jobs_enabled added
export const veeambrJobMetrics = {
  // percent_complete: {
  //   ...metricTypes.percent,
  //   metric: 'percent_complete',
  //   label: 'Progress',
  //   color: Color.metric.primary,
  // },
  // Status metrics based on JobStatus (operational state)
  // jobs_running: {
  //   ...metricTypes.jobs,
  //   metric: 'jobs_running',
  //   label: 'Running',
  //   color: job.active,
  // },
  // jobs_enabled: {
  //   ...metricTypes.jobs,
  //   metric: 'jobs_enabled',
  //   label: 'Enabled',
  //   color: job.success,
  // },
  // Result metrics based on lastResult (SessionResultType)
  jobs_success: {
    ...metricTypes.jobs,
    metric: 'jobs_success',
    label: 'Success',
    color: job.success,
  },
  jobs_warning: {
    ...metricTypes.jobs,
    metric: 'jobs_warning',
    label: 'Warning',
    color: job.warning,
  },
  jobs_fail: {
    ...metricTypes.jobs,
    metric: 'jobs_fail',
    label: 'Failed',
    color: job.fail,
  },
  jobs_active: {
    ...metricTypes.jobs,
    metric: 'jobs_active',
    label: 'Active',
    color: job.active,
  },
  jobs_transferred: {
    ...metricTypes.transferred_bytes,
    metric: 'jobs_transferred',
    label: 'Transferred',
    color: job.transferred,
  },
  jobs_processed: {
    ...metricTypes.transferred_bytes,
    metric: 'jobs_processed',
    label: 'Processed',
    color: job.processed,
  },
  jobs_read: {
    ...metricTypes.transferred_bytes,
    metric: 'jobs_read',
    label: 'Read',
    color: job.read,
  },
  jobs_processing_rate: {
    ...metricTypes.throughput,
    metric: 'jobs_processing_rate',
    label: 'Throughput',
    color: job.processingRate,
  },
} satisfies IMetrics;

// ============================================================================
// METRIC SETS FOR GRAPHS
// ============================================================================

export interface MetricConfig {
  metric: string;
  color: string;
  chartType: MPDefault;
  stacked?: boolean;
  order?: number;
}

export interface MetricGraphConfig {
  title: string;
  metrics: MetricConfig[];
  aggregated?: boolean;
}

export const METRIC_SETS = {
  device: {
    totals: [
      {
        title: 'Capacity Free',
        metrics: [
          { metric: 'capacity_free', color: capacity.free, chartType: MPDefault.AREA_STACKED, stacked: true }
        ]
      },
      {
        title: 'Capacity Used',
        metrics: [
          { metric: 'capacity_used', color: capacity.used, chartType: MPDefault.AREA_STACKED, stacked: true }
        ]
      },
      {
        title: 'Capacity Used %',
        metrics: [
          { metric: 'capacity_used_percent', color: Color.metric.available, chartType: MPDefault.LINE }
        ]
      }
    ]
  },
  // Shared repository metric configuration (used by repository, objectstorage, scaleoutrepository)
  repository: {
    capacity: [
      {
        title: 'Capacity Free',
        metrics: [
          { metric: 'capacity_free', color: capacity.free, chartType: MPDefault.AREA_STACKED, stacked: true }
        ],
        aggregated: true
      },
      {
        title: 'Capacity Used',
        metrics: [
          { metric: 'capacity_used', color: capacity.used, chartType: MPDefault.AREA_STACKED, stacked: true }
        ],
        aggregated: true
      },
      {
        title: 'Capacity Total',
        metrics: [
          { metric: 'capacity_total', color: Color.metric.total, chartType: MPDefault.AREA_STACKED, stacked: true }
        ],
        aggregated: true
      },
      {
        title: 'Capacity Used %',
        metrics: [
          { metric: 'capacity_used_percent', color: Color.metric.primary, chartType: MPDefault.LINE }
        ],
        aggregated: true
      }
    ],
    item: [
      {
        title: 'Capacity',
        metrics: [
          { metric: 'capacity_used', color: capacity.used, chartType: MPDefault.AREA_STACKED, stacked: true, order: 0 },
          { metric: 'capacity_free', color: capacity.free, chartType: MPDefault.AREA_STACKED, stacked: true, order: 1 }
        ]
      },
      {
        title: 'Capacity Used %',
        metrics: [
          { metric: 'capacity_used_percent', color: Color.metric.primary, chartType: MPDefault.LINE }
        ]
      }
    ]
  },
  // proxy: {
  //   capacity: [
  //     {
  //       title: 'Tasks',
  //       metrics: [
  //         { metric: 'current_tasks_count', color: Color.metric.available, chartType: MPDefault.LINE },
  //         { metric: 'max_tasks_count', color: Color.metric.total, chartType: MPDefault.LINE }
  //       ]
  //     },
  //     {
  //       title: 'Utilization %',
  //       metrics: [
  //         { metric: 'utilization_percent', color: Color.metric.primary, chartType: MPDefault.LINE }
  //       ]
  //     }
  //   ],
  //   item: [
  //     {
  //       title: 'Tasks',
  //       metrics: [
  //         { metric: 'current_tasks_count', color: Color.metric.available, chartType: MPDefault.LINE },
  //         { metric: 'max_tasks_count', color: Color.metric.total, chartType: MPDefault.LINE }
  //       ]
  //     },
  //     {
  //       title: 'Utilization %',
  //       metrics: [
  //         { metric: 'utilization_percent', color: Color.metric.primary, chartType: MPDefault.LINE }
  //       ]
  //     }
  //   ]
  // },
  job: {
    totals: [
      {
        title: 'Job Activities',
        metrics: [
          { metric: 'jobs_success', color: job.success, chartType: MPDefault.LINE },
          { metric: 'jobs_warning', color: job.warning, chartType: MPDefault.LINE },
          { metric: 'jobs_fail', color: job.fail, chartType: MPDefault.LINE },
          { metric: 'jobs_active', color: job.active, chartType: MPDefault.LINE }
        ],
        aggregated: false
      },
      {
        title: 'Active Jobs',
        metrics: [
          { metric: 'jobs_active', color: job.active, chartType: MPDefault.AREA, stacked: true }
        ],
        aggregated: true
      },
      {
        title: 'Transferred Data',
        metrics: [
          { metric: 'jobs_transferred', color: job.transferred, chartType: MPDefault.AREA_STACKED, stacked: true }
        ],
        aggregated: true
      },
      {
        title: 'Processed Data',
        metrics: [
          { metric: 'jobs_processed', color: job.processed, chartType: MPDefault.AREA_STACKED, stacked: true }
        ],
        aggregated: true
      },
      {
        title: 'Read Data',
        metrics: [
          { metric: 'jobs_read', color: job.read, chartType: MPDefault.AREA_STACKED, stacked: true }
        ],
        aggregated: true
      },
      {
        title: 'Throughput',
        metrics: [
          { metric: 'jobs_processing_rate', color: job.processingRate, chartType: MPDefault.LINE }
        ],
        aggregated: true
      },

    ],
    item: [
      {
        title: 'Total',
        metrics: [
          { metric: 'jobs_success', color: job.success, chartType: MPDefault.LINE },
          { metric: 'jobs_warning', color: job.warning, chartType: MPDefault.LINE },
          { metric: 'jobs_fail', color: job.fail, chartType: MPDefault.LINE },
          { metric: 'jobs_active', color: job.active, chartType: MPDefault.LINE }
        ]
      },
      {
        title: 'Job Active',
        metrics: [
          { metric: 'jobs_active', color: job.active, chartType: MPDefault.AREA }
        ]
      },
      {
        title: 'Job Success',
        metrics: [
          { metric: 'jobs_success', color: job.success, chartType: MPDefault.AREA }
        ]
      },
      {
        title: 'Job Warning',
        metrics: [
          { metric: 'jobs_warning', color: job.warning, chartType: MPDefault.AREA }
        ]
      },
      {
        title: 'Job Failed',
        metrics: [
          { metric: 'jobs_fail', color: job.fail, chartType: MPDefault.AREA }
        ]
      },
      {
        title: 'Transferred Data',
        metrics: [
          { metric: 'jobs_transferred', color: job.transferred, chartType: MPDefault.AREA }
        ]
      },
      {
        title: 'Processed Data',
        metrics: [
          { metric: 'jobs_processed', color: job.processed, chartType: MPDefault.AREA }
        ]
      },
      {
        title: 'Read Data',
        metrics: [
          { metric: 'jobs_read', color: job.read, chartType: MPDefault.AREA }
        ]
      },
      {
        title: 'Throughput',
        metrics: [
          { metric: 'jobs_processing_rate', color: job.processingRate, chartType: MPDefault.LINE }
        ]
      }
    ]
  }
};

export const SUBSYSTEM_TO_METRIC_SET: Record<string, keyof typeof METRIC_SETS> = {
  'device': 'device',
  'repository': 'repository',
  'objectstorage': 'repository',  // Uses same metrics as repository
  'scaleoutrepository': 'repository',  // Uses same metrics as repository
  // 'proxy': 'proxy',
  'vmbackup': 'job',
  'agentbackup': 'job',
  'backupcopy': 'job',
  'cloudbackup': 'job',
  'vmreplica': 'job',
  'filebackup': 'job',
  'surebackup': 'job',
  'entraidbackup': 'job'
};

export function getMetricSetForSubsystem(subsystem: string): {
  totals?: MetricGraphConfig[];
  capacity?: MetricGraphConfig[];
  item?: MetricGraphConfig[];
} | null {
  const metricSetKey = SUBSYSTEM_TO_METRIC_SET[subsystem];
  if (!metricSetKey) {
    return null;
  }
  return METRIC_SETS[metricSetKey];
}
