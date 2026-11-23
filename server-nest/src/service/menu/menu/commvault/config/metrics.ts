import { UNIT, SHORTCUT } from '@const/subsystemMetricsResponse.constants';
import { Color } from '@const/color.constants';
import { metricTypes } from '@xormon/service/metrics/Definitions';
import { IMetrics } from '@xormon/service/metrics/class/Storage';
import { MPDefault } from '../../TabFactory';

// ============================================================================
// COMMON METRICS - shared across subsystems
// ============================================================================

// Common storage metrics - ordered by typical display order (used, free, total)
export const commonStorageMetrics = {
  capacity_used: {
    ...metricTypes.capacity,
    metric: 'capacity_used',
    label: 'Used Capacity',
    color: Color.palette.red,
  },
  capacity_free: {
    ...metricTypes.capacity,
    metric: 'capacity_free',
    label: 'Free Capacity',
    color: Color.palette.green,
  },
  capacity_total: {
    ...metricTypes.capacity,
    metric: 'capacity_total',
    label: 'Total Capacity',
    color: Color.palette.black,
  },
} satisfies IMetrics;

export const commonJobMetrics = {
  jobs_total: {
    ...metricTypes.jobs,
    metric: 'jobs_total',
    label: 'Total Jobs',
    color: Color.palette.black,
  },
  jobs_success: {
    ...metricTypes.jobs,
    metric: 'jobs_success',
    label: 'Successful',
    color: Color.palette.green,
  },
  jobs_failed: {
    ...metricTypes.jobs,
    metric: 'jobs_failed',
    label: 'Failed',
    color: Color.palette.red,
  },
  jobs_warning: {
    ...metricTypes.jobs,
    metric: 'jobs_warning',
    label: 'Warning',
    color: Color.palette.orange,
  },
} satisfies IMetrics;

// ============================================================================
// SUBSYSTEM-SPECIFIC METRICS
// ============================================================================

// MediaAgent metrics
export const mediaAgentMetrics = {
  ...commonStorageMetrics,
  throughput_read: {
    ...metricTypes.throughput,
    metric: 'throughput_read',
    label: 'Read Throughput',
    color: Color.palette.red,
  },
  throughput_write: {
    ...metricTypes.throughput,
    metric: 'throughput_write',
    label: 'Write Throughput',
    color: Color.palette.red,
  },
} satisfies IMetrics;

// DiskStorage metrics (and other storage types)
// Matches BaseCommvaultStorageSchema columns
export const storageMetrics = {
  ...commonStorageMetrics,
  capacity_used_percent: {
    ...metricTypes.percent,
    metric: 'capacity_used_percent',
    label: 'Capacity Used %',
    color: Color.palette.red,
  },
  size_on_disk: {
    ...metricTypes.capacity,
    metric: 'size_on_disk',
    label: 'Data on Disk (BET)',
    color: Color.palette.blueDark,
  },
  dedupe_savings_percent: {
    ...metricTypes.percent,
    metric: 'dedupe_savings_percent',
    label: 'Dedup Savings',
    color: Color.palette.red,
  },
} satisfies IMetrics;

// Legacy alias for backward compatibility
export const diskStorageMetrics = storageMetrics;

// Library metrics (Tape/Disk Libraries)
// Includes capacity metrics (for disk libraries) and throughput metrics (for all libraries)
export const libraryMetrics = {
  // Capacity metrics (may be null for tape libraries without capacity reporting)
  capacity_total: {
    ...metricTypes.capacity,
    metric: 'capacity_total',
    label: 'Total Capacity',
    color: Color.palette.black,
  },
  capacity_free: {
    ...metricTypes.capacity,
    metric: 'capacity_free',
    label: 'Free Capacity',
    color: Color.palette.green,
  },
  capacity_available: {
    ...metricTypes.capacity,
    metric: 'capacity_available',
    label: 'Available Capacity',
    color: Color.palette.greenDark,
  },
  capacity_used: {
    ...metricTypes.capacity,
    metric: 'capacity_used',
    label: 'Used Capacity',
    color: Color.palette.red,
  },
  capacity_used_percent: {
    ...metricTypes.percent,
    metric: 'capacity_used_percent',
    label: 'Capacity Used %',
    color: Color.palette.red,
  },
  // Throughput metrics (available for all libraries)
  // These use 1h (60min) interval data instead of standard 5min
  throughput_1h: {
    ...metricTypes.throughput,
    unit: UNIT.terabytes_per_hour,
    shortcut: SHORTCUT.terabytes_per_hour,
    unitLabel: 'TB/h',
    metric: 'throughput_1h',
    label: 'Throughput',
    color: Color.palette.red,
    defaultPrecision: 1,
    overrideInterval: 60,
  },
  bytes_backed_up_1h: {
    ...metricTypes.transferred_bytes,
    unit: UNIT.terabytes_per_hour,
    shortcut: SHORTCUT.terabytes_per_hour,
    unitLabel: 'TB/h',
    metric: 'bytes_backed_up_1h',
    label: 'Bytes Backed Up',
    color: Color.palette.red,
    defaultPrecision: 1,
    overrideInterval: 60,
  },
} satisfies IMetrics;

// Job metrics (backup, restore, etc.)
export const backupJobMetrics = {
  ...commonJobMetrics,
  data_transferred: {
    ...metricTypes.transferred_bytes,
    metric: 'data_transferred',
    label: 'Data Transferred',
    color: Color.palette.blue,
  },
  avg_duration: {
    ...metricTypes.duration,
    metric: 'avg_duration',
    label: 'Avg Duration',
    color: Color.palette.orange,
    defaultPrecision: 0,
  },
} satisfies IMetrics;

// ============================================================================
// COMMVAULT JOB METRICS - Based on BaseCommvaultJobSchema
// ============================================================================

/**
 * Individual job metrics - for specific backup/restore jobs
 * These match the columns in BaseCommvaultJobSchema
 * NEW SCHEMA: Only metrics available during active job execution
 */
export const commvaultJobMetrics = {
  // === COMMON METRICS ===

  // Size metrics (bytes)
  size_of_application: {
    ...metricTypes.capacity,
    metric: 'size_of_application',
    label: 'Application Size',
    color: Color.palette.red,
  },

  // Progress metrics
  percent_complete: {
    ...metricTypes.percent,
    metric: 'percent_complete',
    label: 'Progress',
    color: Color.palette.red,
  },
  job_elapsed_time: {
    ...metricTypes.duration,
    metric: 'job_elapsed_time',
    label: 'Elapsed Time',
    color: Color.palette.red,
    defaultPrecision: 0,
  },

  // File metrics (count)
  num_of_files_transferred: {
    ...metricTypes.load,
    unit: UNIT.quantity,
    shortcut: SHORTCUT.quantity,
    metric: 'num_of_files_transferred',
    label: 'Files Transferred',
    color: Color.palette.red,
    defaultPrecision: 0,
  },
  files_per_second: {
    ...metricTypes.load,
    unit: UNIT.files_per_second,
    shortcut: SHORTCUT.files_per_second,
    metric: 'files_per_second',
    label: 'File Rate',
    color: Color.palette.redDark,
    defaultPrecision: 2,
  },

  // Performance metrics (throughput - bytes/second, displayed as MB/s)
  current_throughput_bps: {
    ...metricTypes.throughput,
    metric: 'current_throughput_bps',
    label: 'Current Throughput',
    color: Color.palette.redDark,
  },
  average_throughput_bps: {
    ...metricTypes.throughput,
    metric: 'average_throughput_bps',
    label: 'Average Throughput',
    color: Color.palette.redDark,
  },

  // === STATUS METRICS ===

  // Status metrics (1 if job has this status, 0 otherwise)
  jobs_running: {
    ...metricTypes.jobs,
    metric: 'jobs_running',
    label: 'Running',
    color: Color.palette.blue,
  },
  jobs_completed: {
    ...metricTypes.jobs,
    metric: 'jobs_completed',
    label: 'Completed',
    color: Color.palette.green,
  },
  jobs_failed: {
    ...metricTypes.jobs,
    metric: 'jobs_failed',
    label: 'Failed',
    color: Color.palette.red,
  },
  jobs_pending: {
    ...metricTypes.jobs,
    metric: 'jobs_pending',
    label: 'Pending',
    color: Color.palette.orange,
  },
  jobs_killed: {
    ...metricTypes.jobs,
    metric: 'jobs_killed',
    label: 'Killed',
    color: Color.palette.redDark,
  },
} satisfies IMetrics;

// ============================================================================
// METRIC SETS FOR GRAPHS - Configuration for Totals or Capacity and Item pages
// ============================================================================

/**
 * Graph configuration for a single metric in a tab
 */
export interface MetricConfig {
  metric: string;          // Metric name (must match metric definition above)
  color: string;           // Color from Color.palette
  chartType: MPDefault;    // Chart type from MPDefault enum (LINE, AREA_STACKED, etc.)
  overrideInterval?: number; // Optional custom interval in minutes (e.g., 60 for 1h data)
  defaultPrefix?: string;  // Optional default unit prefix (e.g., UNIT_PREFIX.mega for MB/s)
  stacked?: boolean;       // Optional override for stacked property (overrides chartType default)
  order?: number;          // Optional display order (negative values display below X axis)
}

/**
 * Graph configuration for a tab (can contain one or multiple metrics)
 */
export interface MetricGraphConfig {
  title: string;           // Tab title (e.g., "Capacity", "Capacity Used %")
  metrics: MetricConfig[]; // One or more metrics to display in this tab
  aggregated?: boolean;    // Override aggregation behavior for this tab
  // - true: aggregate metrics from multiple items (sum/avg)
  // - false: show single item or device-level metric (no aggregation)
  // - undefined: use default logic based on context
}

/**
 * Metric Sets define which metrics should be displayed in graphs
 * for different subsystem types (Storage, MediaAgent, Jobs, etc.)
 *
 * This separates:
 * - Data layer (storageMetrics, mediaAgentMetrics) = what metrics ARE
 * - Presentation layer (METRIC_SETS) = how metrics are DISPLAYED
 */
export const METRIC_SETS = {
  // Storage subsystems (DiskStorage, CloudStorage, LocalStorage, StoragePool, etc.)
  storage: {
    capacity: [
      {
        title: 'Capacity free',
        metrics: [
          { metric: 'capacity_free', color: Color.palette.green, chartType: MPDefault.AREA, stacked: true }
        ]
      },
      {
        title: 'Capacity Used',
        metrics: [
          { metric: 'capacity_used', color: Color.palette.red, chartType: MPDefault.AREA, stacked: true }
        ]
      },
      {
        title: 'Capacity Used %',
        metrics: [
          { metric: 'capacity_used_percent', color: Color.palette.red, chartType: MPDefault.LINE }
        ]
      },
      {
        title: 'Data on Disk (BET)',
        metrics: [
          { metric: 'size_on_disk', color: Color.palette.red, chartType: MPDefault.LINE }
        ]
      },
      {
        title: 'Dedup Savings %',
        metrics: [
          { metric: 'dedupe_savings_percent', color: Color.palette.red, chartType: MPDefault.LINE }
        ]
      }
    ],
    item: [
      // For items: group related metrics together for better insights
      // Stacked order: lower order = bottom layer (at Y axis), higher order = top layer
      {
        title: 'Capacity',
        metrics: [
          { metric: 'capacity_used', color: Color.palette.red, chartType: MPDefault.AREA, stacked: true, order: 0 },
          { metric: 'capacity_free', color: Color.palette.green, chartType: MPDefault.AREA, stacked: true, order: 1 },
          { metric: 'size_on_disk', color: Color.palette.blueDark, chartType: MPDefault.LINE, stacked: false, order: 3 },
          { metric: 'capacity_total', color: Color.palette.black, chartType: MPDefault.LINE, stacked: false, order: 4 },
        ]
      },
      {
        title: 'Capacity Used %',
        metrics: [
          { metric: 'capacity_used_percent', color: Color.palette.red, chartType: MPDefault.LINE },
        ]
      },
      {
        title: 'Dedup Savings %',
        metrics: [
          { metric: 'dedupe_savings_percent', color: Color.palette.red, chartType: MPDefault.LINE }
        ]
      }
    ]
  },

  // Library subsystem (Tape/Disk Libraries)
  library: {
    capacity: [
      // Throughput metrics (1h interval data)
      {
        title: 'Throughput',
        metrics: [
          { metric: 'throughput_1h', color: Color.palette.red, chartType: MPDefault.LINE, overrideInterval: 60 }
        ]
      }
    ],
    item: [
      {
        title: 'Throughput',
        metrics: [
          { metric: 'throughput_1h', color: Color.palette.red, chartType: MPDefault.LINE, overrideInterval: 60 }
        ]
      }
    ]
  },

  // MediaAgent subsystem
  // UPDATE: MediaAgent dont use cpaacity and throughput metrics
  mediaagent: {
    capacity: [
      {
        title: 'Capacity free',
        metrics: [
          { metric: 'capacity_free', color: Color.palette.green, chartType: MPDefault.AREA }
        ]
      },
      {
        title: 'Capacity Used',
        metrics: [
          { metric: 'capacity_used', color: Color.palette.red, chartType: MPDefault.AREA }
        ]
      },
      {
        title: 'Read Throughput',
        metrics: [
          { metric: 'throughput_read', color: Color.palette.red, chartType: MPDefault.LINE }
        ]
      },
      {
        title: 'Write Throughput',
        metrics: [
          { metric: 'throughput_write', color: Color.palette.red, chartType: MPDefault.LINE }
        ]
      }
    ],
    item: [
      // For items: combine free+used in one tab, and read+write throughput together
      {
        title: 'Capacity',
        metrics: [
          { metric: 'capacity_free', color: Color.palette.green, chartType: MPDefault.AREA, stacked: true },
          { metric: 'capacity_used', color: Color.palette.red, chartType: MPDefault.AREA, stacked: true }
        ]
      },
      {
        title: 'Throughput',
        metrics: [
          { metric: 'throughput_read', color: Color.palette.redDark, chartType: MPDefault.LINE },
          { metric: 'throughput_write', color: Color.palette.blueDark, chartType: MPDefault.LINE }
        ]
      }
    ]
  },

  // Job subsystems (vmbackup, sqlbackup, oraclebackup, etc.)
  job: {
    totals: [
      // Job status metrics - aggregated counts
      {
        title: 'Job Activities',
        metrics: [
          { metric: 'jobs_completed', color: Color.palette.green, chartType: MPDefault.LINE },
          { metric: 'jobs_failed', color: Color.palette.red, chartType: MPDefault.LINE },
          { metric: 'jobs_killed', color: Color.palette.black, chartType: MPDefault.LINE },
          { metric: 'jobs_pending', color: Color.palette.orange, chartType: MPDefault.LINE },
          { metric: 'jobs_running', color: Color.palette.blue, chartType: MPDefault.LINE }
        ],
        aggregated: true // Sum status flags across all jobs
      },
      {
        title: 'Active Jobs',
        metrics: [
          { metric: 'jobs_running', color: Color.palette.red, chartType: MPDefault.LINE }
        ],
        aggregated: true // Sum across all jobs
      },
      // Performance metrics - aggregated from individual jobs
      {
        title: 'Throughput',
        metrics: [
          { metric: 'current_throughput_bps', color: Color.palette.redDark, chartType: MPDefault.LINE }
        ],
        aggregated: true // Aggregate across all jobs
      },
      {
        title: 'Data Volume',
        metrics: [
          { metric: 'size_of_application', color: Color.palette.red, chartType: MPDefault.LINE }
        ],
        aggregated: true // Aggregate across all jobs
      },
      {
        title: 'Files Transferred',
        metrics: [
          { metric: 'num_of_files_transferred', color: Color.palette.red, chartType: MPDefault.LINE }
        ],
        aggregated: true // Aggregate across all jobs
      },
      {
        title: 'File Rate',
        metrics: [
          { metric: 'files_per_second', color: Color.palette.redDark, chartType: MPDefault.LINE }
        ],
        aggregated: true // Aggregate across all jobs
      }
    ],
    item: [
      // For individual jobs - detailed metrics (active jobs only)
      // Status tab first - shows job status progression
      {
        title: 'Total',
        metrics: [
          // Ordered alphabetically by label: Completed, Failed, Killed, Pending, Running
          { metric: 'jobs_completed', color: Color.palette.green, chartType: MPDefault.LINE },
          { metric: 'jobs_failed', color: Color.palette.red, chartType: MPDefault.LINE },
          { metric: 'jobs_killed', color: Color.palette.black, chartType: MPDefault.LINE },
          { metric: 'jobs_pending', color: Color.palette.orange, chartType: MPDefault.LINE },
          { metric: 'jobs_running', color: Color.palette.blue, chartType: MPDefault.LINE }
        ]
      },
      {
        title: 'Job Active',
        metrics: [
          { metric: 'jobs_running', color: Color.palette.red, chartType: MPDefault.LINE }
        ]
      },
      {
        title: 'Job Failed',
        metrics: [
          { metric: 'jobs_failed', color: Color.palette.red, chartType: MPDefault.LINE }
        ]
      },
      {
        title: 'Progress',
        metrics: [
          { metric: 'percent_complete', color: Color.palette.red, chartType: MPDefault.LINE }
        ]
      },
      {
        title: 'Throughput',
        metrics: [
          { metric: 'current_throughput_bps', color: Color.palette.redDark, chartType: MPDefault.LINE }
        ]
      },
      {
        title: 'Data Size',
        metrics: [
          { metric: 'size_of_application', color: Color.palette.red, chartType: MPDefault.LINE }
        ]
      },
      {
        title: 'Transferred Data',
        metrics: [
          { metric: 'num_of_files_transferred', color: Color.palette.red, chartType: MPDefault.LINE }
        ]
      },
      {
        title: 'File Rate',
        metrics: [
          { metric: 'files_per_second', color: Color.palette.redDark, chartType: MPDefault.LINE }
        ]
      }
    ]
  }
};

/**
 * Maps subsystem names to their metric set
 */
export const SUBSYSTEM_TO_METRIC_SET: Record<string, keyof typeof METRIC_SETS> = {
  // Storage subsystems - all use the same 'storage' metric set
  'diskstorage': 'storage',
  'cloudstorage': 'storage',
  'hyperscalestorage': 'storage',
  'localstorage': 'storage',
  //'storagepool': 'storage',
  'tapestorage': 'storage',

  // Library (Tape/Disk Libraries)
  'library': 'library',

  // MediaAgent
  'mediaagent': 'mediaagent',

  // Job subsystems - all use the same 'job' metric set
  'jobs': 'job',  // Root jobs totals (aggregates all job types)
  'vmbackup': 'job',
  'sqlbackup': 'job',
  'oraclebackup': 'job',
  'filesystembackup': 'job',
  'exchangebackup': 'job',
  'mysqlbackup': 'job',
  'postgresqlbackup': 'job',
  'activedirectorybackup': 'job',
  'sapbackup': 'job',
  'microsoft365backup': 'job',
  'hypervbackup': 'job',
  'sharepointbackup': 'job',
  'otherbackup': 'job'

  // Future subsystems:
  // 'client': 'client',
};

/**
 * Helper function to get metric set configuration for a subsystem
 * @param subsystem - Subsystem name (e.g., 'diskstorage', 'mediaagent')
 * @returns Metric set with totals/capacity and item configurations, or null if not found
 * - Storage subsystems use 'capacity' property
 * - Job subsystems use 'totals' property
 */
export function getMetricSetForSubsystem(subsystem: string): {
  totals?: MetricGraphConfig[];
  capacity?: MetricGraphConfig[];
  item: MetricGraphConfig[];
} | null {
  const metricSetKey = SUBSYSTEM_TO_METRIC_SET[subsystem];
  if (!metricSetKey) {
    //console.log(`[getMetricSetForSubsystem] No metric set configured for subsystem: ${subsystem}`);
    return null;
  }
  return METRIC_SETS[metricSetKey];
}
