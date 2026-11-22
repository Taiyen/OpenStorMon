import * as _Class from './Classes';
import { IMetric } from './Classes';
import { ClassKey } from "@const/class.constants";
import { MetricsWrapper } from './MetricsWrapper';
import { App } from '@xormon/service/configuration/App';

export interface MetricSimpleItem {
  [key: string]: number;
}

export interface MetricItem {
  [key: string]: {
    [key: string]: number;
  };
}

export interface ParentType {
  label: string;
  subsystem: string;
  hasPage: boolean;
}

export class Metric {
  static readonly INTERVAL_1_M = 1;
  static readonly INTERVAL_5_M = 5;
  static readonly INTERVAL_1_H = 60;
  static readonly INTERVAL_6_H = 360;
  static readonly INTERVAL_1_D = 1440;

  static readonly SCHEMA = 'metrics.';

  static readonly LOCF: number = 2;

  static getLocf(metric, hwtype?, subsystem?, adjustForDataload: boolean = true): number {
    if (App.isDemo()) { // Demo: fill gaps in the graph so lines stay connected
      return 1000;
    }
    let reverseExeptions = {
      ecs: {
        node: ['resp_t_r', 'resp_t_w', 'read', 'write', 'data_rate', 'read_tps', 'write_tps', 'tps_rate', 'error_tps'],
        vdc: ['resp_t_r', 'resp_t_w', 'read', 'write', 'data_rate', 'read_tps', 'write_tps', 'tps_rate', 'error_tps'],
        device: ['read', 'write', 'data_rate', 'resp_t_r', 'resp_t_w']
      }
    };

    let hourExeptions = {
      aws: { // change it to 5m exception in the future
        ec2: [],
        ebs: [],
        rds: [],
        lambda: [],
        api: []
      },
      vmware: {
        datastore: ['disk_capacity', 'disk_used', 'disk_provisioned', 'disk_percent_used', 'free_space'],
      },
      fusioncompute: {
        datastore: ['used', 'free', 'total', 'capacity_used_percent'],
      },
      hcp: {
        device: ['object_total', 'ingested'],
        tenant: [],
        namespace: []
      },
      ibmtsm: {
        activity: [],
        device: [],
        library: [],
        node: [],
        pool: [],
        volume: [],
      },
      timescaledb: {
        hw_type: [],
      },
      linux: {
        fs: ['fs_total', 'fs_used', 'fs_available', 'fs_usage'],
      },
      solaris: {
        fs: ['fs_total', 'fs_used', 'fs_available', 'fs_usage'],
      },
      oracledb: {
        datafile: ['capacity_used', 'capacity_total', 'capacity_free', 'capacity_percent'],
        tablespace: ['io_rate', 'write', 'read', 'rw_ratio', 'latency_read', 'latency_write', 'size', 'capacity_free', 'capacity_used', 'capacity_total', 'capacity_percent'],
        asmdiskgroup: ['capacity_total', 'capacity_free', 'capacity_used', 'capacity_percent', 'usable_file', 'required_mirror_free', 'offline_disks'],
        asmdisk: ['capacity_total', 'capacity_free', 'capacity_used', 'capacity_percent', 'read', 'write', 'io_rate', 'rw_ratio',
          'bytes_read', 'bytes_written', 'data_rate', 'latency_read', 'latency_write', 'read_errs', 'write_errs',
          'hot_read', 'hot_write', 'hot_bytes_read', 'hot_bytes_written',
          'cold_read', 'cold_write', 'cold_bytes_read', 'cold_bytes_written'],
        instance: ['archivelog', 'open_read_write', 'used', 'free', 'temp_files', 'log_capacity', 'control_files', 'recoveryused', 'recoverysize']
      },
      vmax: {
        tdev: [],
      },
      ds8k: {
        device: [],
        rank: [],
        tier: [],
        pool: [],
        volume_group: [],
        volume: [],
        port: [],
        host: [],
      }
      //,
      //sanbrcd: {
      //  'sanport': ['sfp_power_in', 'sfp_power_out'],
      //}
    };

    if (hwtype && subsystem && reverseExeptions[hwtype]) {
      const metricList = reverseExeptions[hwtype][subsystem] ? reverseExeptions[hwtype][subsystem] : [];
      if (metricList.includes(metric)) {
        return adjustForDataload ? Metric.LOCF : 1;
      } else {
        return adjustForDataload ? 15 : 12;
      }
    } else {
      if (hwtype && subsystem && hourExeptions[hwtype] && hourExeptions[hwtype][subsystem] &&
        (hourExeptions[hwtype][subsystem].length === 0 || hourExeptions[hwtype][subsystem].includes(metric))) {
        return adjustForDataload ? 15 : 4;
      } else if (metric == "time_difference" || metric == "rss") {
        return 12;
      } else {
        return adjustForDataload ? Metric.LOCF : 1;
      }
    }
  }
  /**
   * @deprecated Use the method in MetricsWrapper.ts
   */
  static async getMetrics(hwType: string, subsystem: string, exclude: boolean = false): Promise<_Class.IMetric[]> {
    return MetricsWrapper.getMetrics(hwType, subsystem, 'customGroup');
  }

  /**
   * @deprecated Use the method in MetricsWrapper.ts
   */
  static getHeatmapLabels(_class: ClassKey, hwType: string, subsystem: string): { [key: string]: string; } {
    return MetricsWrapper.getHeatmapLabels(_class, hwType, subsystem);
  }

  /**
   * @deprecated Use the method in MetricsWrapper.ts
   */
  static getMetric(_class: ClassKey, hwType: string, subsystem: string, metric: string): Partial<IMetric> {
    return MetricsWrapper.getMetric(_class, hwType, subsystem, metric);
  }

  /**
   * @deprecated Use the method in MetricsWrapper.ts
   */
  static async getMetricFindClass(hwType: string, subsystem: string, metric: string): Promise<Partial<IMetric>> {
    return MetricsWrapper.getMetricFindClass(hwType, subsystem, metric);
  }

  /**
   * @deprecated Use the method in MetricsWrapper.ts
   */
  static getParent(_class: ClassKey, hwType: string, subsystem: string): ParentType {
    return MetricsWrapper.getParent(_class, hwType, subsystem);
  }

  /**
   * @deprecated Use the method in MetricsWrapper.ts
   */
  static getParentInfo(_class: ClassKey, hwType: string, parent: string): ParentType {
    return MetricsWrapper.getParentInfo(_class, hwType, parent);
  }
}
