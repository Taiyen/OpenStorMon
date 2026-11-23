import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";
import { metricTypes } from '../Definitions';
import { Color } from '@const/color.constants';

/**
 * Shared Builder for creating flexible subsystem configurations
 * Used across different metric classes (Tape, Backup, etc.)
 */

export interface BasicSubsystemConfig {
  /** Display label for the subsystem */
  label: string;
}

/**
 * Builder for creating flexible subsystem configurations
 */
export class SubsystemConfigBuilder {
  private config: any = {};

  constructor(label: string) {
    this.config.label = label;
  }

  /**
   * Add overview configuration
   */
  withOverview(overview: any) {
    this.config.overview = overview;
    return this;
  }

  /**
   * Add metrics configuration
   * If metrics is an array, it will be merged into a single object
   */
  withMetrics(metrics: any) {
    if (Array.isArray(metrics)) {
      // Merge array of metric objects into single object
      this.config.metrics = metrics.reduce((acc, metricObj) => {
        return { ...acc, ...metricObj };
      }, {});
    } else {
      this.config.metrics = metrics;
    }
    return this;
  }

  /**
   * Add configuration section
   */
  withConfiguration(configuration: any) {
    this.config.configuration = configuration;
    return this;
  }

  /**
   * Add excluded tools configuration for subsystems without metrics
   */
  withExcludedTools(tools: any) {
    this.config.excludedTools = tools;
    return this;
  }

  /**
   * Enable alias support for this subsystem (shown in the Alias dropdown)
   */
  withAliases(enabled: boolean = true) {
    this.config.aliases = enabled;
    return this;
  }

   /**
   * Enable custom links support for this subsystem
   */
  withCustomLinks(enabled: boolean = true) {
    this.config.customLinks = enabled;
    return this;
  }

  /**
   * Add views configuration
   */
  withViews(views: any) {
    this.config.views = views;
    return this;
  }

  /**
   * Add modal generators configuration
   * Modal generators define how to create modal content from data
   *
   * @example
   * .withModalGenerators({
   *   backup_locations: {
   *     title: 'Backup Locations',
   *     type: 'table',
   *     dataPath: 'backup_locations',  // path to data in item object
   *     columns: [
   *       { key: 'name', label: 'Name', trim: true },
   *       { key: 'status', label: 'Status', trim: true }
   *     ]
   *   }
   * })
   */
  withModalGenerators(modalGenerators: any) {
    this.config.modalGenerators = modalGenerators;
    return this;
  }

  /**
   * Build and return the final configuration
   */
  build() {
    const config = { ...this.config };

    // Validate views against configuration
    if (config.views && config.configuration) {
      Object.entries(config.views).forEach(([viewName, view]: [string, any]) => {
        if (view.keys && Array.isArray(view.keys)) {
          view.keys.forEach((key: string) => {
            if (!config.configuration[key]) {
              console.warn(`SubsystemConfigBuilder: View '${viewName}' references key '${key}' that doesn't exist in configuration for subsystem '${config.label}'`);
            }
          });
        }
      });
    }

    return config;
  }

  // Static factory methods for common patterns
  static basic(label: string): BasicSubsystemConfig {
    return { label };
  }

  static withLabel(label: string) {
    return new SubsystemConfigBuilder(label);
  }

  /**
   * Create subsystem without metrics (excluded from tools)
   */
  static withoutMetrics(label: string) {
    return new SubsystemConfigBuilder(label).withExcludedTools({ all: true });
  }

  // ============================================================================
  // TODO: REFACTOR METRICS - Replace static methods with generic approach
  // ============================================================================
  // Current implementation uses static methods for each metric type (standardMetrics,
  // driveMetrics, etc.). This should be refactored to use a generic class/method
  // that can generate metrics based on configuration rather than hardcoding them.
  //
  // Proposed approach:
  // - Create a MetricDefinitionBuilder class
  // - Use configuration objects to define metric types
  // - Generate metrics dynamically based on subsystem type
  //
  // This will eliminate code duplication and make the system more maintainable.
  // ============================================================================

  // Common metric sets as static methods
  static standardMetrics() {
    return {
      capacity_total: { metric: 'capacity_total', label: 'Total', longLabel: 'Capacity Total', ...metricTypes.capacity },
      capacity_compressed_total: { metric: 'capacity_compressed_total', label: 'Total', longLabel: 'Capacity Compressed Total', ...metricTypes.capacity },
      drives_total: { metric: 'drives_total', label: 'Total Drives', longLabel: 'Total Drives', ...metricTypes.load, defaultPrecision: 0, color: Color.metric.total },
      drives_with_cartridge: { metric: 'drives_with_cartridge', label: 'Used Drives', longLabel: 'Used Drives', ...metricTypes.load, defaultPrecision: 0, color: Color.metric.used },
    };
  }

  static driveMetrics() {
    return {
      drive_has_cartridge: {
        metric: 'drive_has_cartridge',
        label: 'Used Drive',
        longLabel: 'Used Drive',
        unit: UNIT.count,
        shortcut: '',
        defaultPrecision: 0,
        color: Color.metric.primary,
      },
    };
  }

  static driveMountMetrics() {
    return {
      ...this.mountMetrics()
    }
  }

  static driveOperationsMetrics() {
    return {
      ...this.driveMountMetrics(),
      cleans_max: {
        metricType: 'count',
        unit: UNIT.count,
        shortcut: SHORTCUT.count,
        metric: 'cleans_max',
        label: 'Cleans',
        longLabel: 'Cleans',
        color: Color.metric.primary,
        defaultPrecision: 0,
        overrideInterval: 60
      }
    }
  }

  static driveTransferMetrics() {
    return {
      data_rate_max: {
        metricType: 'throughput',
        unit: UNIT.terabytes_per_hour,
        unitLabel: 'TB/h',
        shortcut: SHORTCUT.terabytes_per_hour,
        metric: 'data_rate_max',
        label: 'Data',
        color: Color.metric.primary,
        defaultPrecision: 1,
        overrideInterval: 60
      },
      read_max: {
        metricType: 'throughput',
        unit: UNIT.terabytes_per_hour,
        unitLabel: 'TB/h',
        shortcut: SHORTCUT.terabytes_per_hour,
        metric: 'read_max',
        label: 'Read',
        longLabel: 'Data Read',
        color: Color.metric.primary,
        defaultPrecision: 1,
        overrideInterval: 60
      },
      write_max: {
        metricType: 'throughput',
        unit: UNIT.terabytes_per_hour,
        unitLabel: 'TB/h',
        shortcut: SHORTCUT.terabytes_per_hour,
        metric: 'write_max',
        label: 'Write',
        longLabel: 'Data Write',
        color: Color.metric.primary,
        defaultPrecision: 1,
        overrideInterval: 60
      },
    }
  }

  static driveThroughputMetrics() {
    return {
      ...this.driveTransferMetrics(),
      compressed_data_write_max: {
        metricType: 'throughput',
        unit: UNIT.terabytes_per_hour,
        unitLabel: 'TB/h',
        shortcut: SHORTCUT.terabytes_per_hour,
        metric: 'compressed_data_write_max',
        label: 'Compressed Data Write',
        defaultPrecision: 1,
        color: Color.metric.primary,
        overrideInterval: 60
      },
      compression_ratio_max: {
        metricType: 'ratio',
        unit: UNIT.ratio,
        shortcut: SHORTCUT.ratio,
        metric: 'compression_ratio_max',
        label: 'Compression',
        defaultPrecision: 1,
        color: Color.metric.primary,
        overrideInterval: 60
      },
    };
  }

  static driveErrorsMetrics() {
    // Only TS4500 uses these; values are corrected-error counts, hence the "Corrected" labels (keys unchanged).
    return {
      read_error_max: {
        metricType: 'count',
        unit: UNIT.count,
        shortcut: SHORTCUT.count,
        metric: 'read_error_max',
        label: 'Corrected Read Errors',
        longLabel: 'Corrected Read Errors',
        color: Color.metric.primary
      },
      write_error_max: {
        metricType: 'count',
        unit: UNIT.count,
        shortcut: SHORTCUT.count,
        metric: 'write_error_max',
        label: 'Corrected Write Errors',
        longLabel: 'Corrected Write Errors',
        color: Color.metric.primary
      },
      uncorected_error_max: {
        metricType: 'count',
        unit: UNIT.count,
        shortcut: SHORTCUT.count,
        metric: 'uncorected_error_max',
        label: 'Uncorrected Errors',
        longLabel: 'Uncorrected Errors',
        color: Color.metric.primary
      }
    }
  }

  static mountMetrics() {
    return {
      mounts_max: {
        metricType: 'count',
        unit: UNIT.count,
        shortcut: SHORTCUT.count,
        metric: 'mounts_max',
        label: 'Mounts',
        longLabel: 'Mounts',
        color: Color.metric.primary,
        defaultPrecision: 0,
        overrideInterval: 60
      },
    }
  }

  static transfersMetrics() {
    return {
      data_rate_max: {
        metricType: 'throughput',
        unit: UNIT.terabytes_per_hour,
        unitLabel: 'TB/h',
        shortcut: SHORTCUT.terabytes_per_hour,
        defaultPrecision: 2,
        metric: 'data_rate_max',
        label: 'Data',
        color: Color.metric.primary,
        overrideInterval: 60
      },
      read_max: {
        metricType: 'throughput',
        unit: UNIT.terabytes_per_hour,
        unitLabel: 'TB/h',
        shortcut: SHORTCUT.terabytes_per_hour,
        metric: 'read_max',
        label: 'Read',
        longLabel: 'Data Read',
        color: Color.metric.primary,
        overrideInterval: 60
      },
      write_max: {
        metricType: 'throughput',
        unit: UNIT.terabytes_per_hour,
        unitLabel: 'TB/h',
        shortcut: SHORTCUT.terabytes_per_hour,
        metric: 'write_max',
        label: 'Write',
        longLabel: 'Data Write',
        color: Color.metric.primary,
        overrideInterval: 60
      }
    }
  }

  static libraryMetrics() {
    return {
      ...this.mountMetrics(),
      ...this.transfersMetrics(),
      compressed_data_write_max: {
        metricType: 'throughput',
        unit: UNIT.terabytes_per_hour,
        unitLabel: 'TB/h',
        shortcut: SHORTCUT.terabytes_per_hour,
        metric: 'compressed_data_write_max',
        label: 'Compressed Data Write',
        color: Color.metric.primary,
        overrideInterval: 60
      },
      imports_max: {
        metricType: 'count',
        unit: UNIT.count,
        shortcut: SHORTCUT.count,
        metric: 'imports_max',
        label: 'Imports',
        longLabel: 'Imports',
        color: Color.metric.primary,
        overrideInterval: 60
      },
      exports_max: {
        metricType: 'count',
        unit: UNIT.count,
        shortcut: SHORTCUT.count,
        metric: 'exports_max',
        label: 'Exports',
        longLabel: 'Exports',
        color: Color.metric.primary,
        overrideInterval: 60
      },
      moves_max: {
        metricType: 'count',
        unit: UNIT.count,
        shortcut: SHORTCUT.count,
        metric: 'moves_max',
        label: 'Moves',
        longLabel: 'Moves',
        color: Color.metric.primary
      },
      compression_ratio_max: {
        metricType: 'ratio',
        unit: UNIT.ratio,
        shortcut: SHORTCUT.ratio,
        metric: 'compression_ratio_max',
        label: 'Compression',
        color: Color.metric.primary,
        overrideInterval: 60
      },
    };
  }
}

