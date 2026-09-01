import { MetricAdapter } from './MetricAdapter';
import { CONFIG_MAPPING, METRICS_CONFIG } from './metricsConfig';
import { CephHealthConfigProps, evaluateHealthStatus } from './HealthStatusEvaluator';
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import { Metric } from './Metric';
import { ServiceLogger } from '../ts-modules/ServiceLogger';
import { MicroserviceTaskDataDTO } from '@xormon/common/microserviceTaskData.dto';
import { HealthStatusItem } from "@xormon/common/healthStatus.dto";

/**

    Class representing a manager for metrics, handling metric processing,
    transformations, and log output.
    @class
 */
export class MetricManager {
  private previousMetrics: Metric[] = [];
  private currentMetrics: Metric[] = [];
  private previousResetKeys: Set<string> = new Set();
  private currentResetKeys: Set<string> = new Set();
  private idToNameMap: Record<string, Record<string, string>> = {};
  private timeGapTooLarge: boolean = false;
  private cache: {
    perfsOutput?: Record<string, any>;
    archOutput?: any[];
    healthStatusOutput?: { data: Record<string, any>; status: HealthStatusItem };
  } = {};

  // Maximum acceptable time gap in seconds (10 minutes)
  private static readonly MAX_TIME_GAP = 15 * 60;

  // Anomaly diagnostics thresholds. We DO NOT use these to filter data - the
  // calculated value is still propagated to the UI as-is. The thresholds only
  // decide when a WARN entry is emitted so support can collect evidence for
  // spike incidents (counter glitches after OSD restart, MGR cache anomalies,
  // etc.). Values picked deliberately low: anything above these levels for a
  // single Ceph metric is already exceptional and worth investigating.
  private static readonly ANOMALY_RATE_THRESHOLD = 50_000;        // ops/s per metric
  private static readonly ANOMALY_LATENCY_THRESHOLD_SEC = 60;     // s per op (raw, before ms conversion)

  /**
   * Initializes the MetricManager instance.
   * @param props - The properties of the task data.
   * @param logger - The logger instance for log output.
   */
  constructor(private props: MicroserviceTaskDataDTO & CephHealthConfigProps, private logger: ServiceLogger) {
    if (!this.logger) {
      this.logger = new ServiceLogger(
        this.props.data.microservice,
        props.data.hostcfg_id,
        props.data.hostalias,
        true, // colored output
        ''
      );
    }
  }

  /**
   * Always-on anomaly diagnostic. Routed through ServiceLogger.info which
   * is not gated by debugLevel (only debug() is level-filtered), so this
   * lands in the regular service log file regardless of how verbose the
   * customer has configured their setup. Prefix is intentionally distinct
   * (CEPH-ANOMALY) so support can grep it out of the service log.
   */
  private logAnomaly(message: string): void {
    this.logger.info(`WARN CEPH-ANOMALY ${message}`);
  }

  hasValidData(): boolean {
    return this.currentMetrics.length > 0 && !this.timeGapTooLarge;
  }

  hasCurrentData(): boolean {
    return this.currentMetrics.length > 0;
  }

  /**
   * Loads previous metrics from a string input.
   * @param data - The previous metric data in string format.
   * @param timeDifference - Optional time difference in seconds between current and previous data
   */
  loadPreviousMetrics(data: string, timeDifference: number | null = null, resetKeys: string[] = []): void {
    this.previousMetrics = MetricAdapter.parseMetrics(data);
    this.previousResetKeys = new Set(resetKeys);
    this.currentResetKeys.clear();

    // Check if the time gap is too large (only if time difference is provided)
    if (timeDifference !== null && timeDifference > MetricManager.MAX_TIME_GAP) {
      this.timeGapTooLarge = true;
      this.logger.debug(`Time gap between current and previous data is too large: ${timeDifference} seconds`, 1);
      this.logger.debug(`This exceeds the maximum allowed gap of ${MetricManager.MAX_TIME_GAP} seconds`, 1);
      this.logger.debug(`Data will not be processed to avoid inaccurate calculations`, 1);
      // Always-on visibility: a too-large gap means the entire cycle is
      // skipped which is an exceptional event support should know about
      // when investigating gaps in customer charts.
      this.logAnomaly(
        `time gap too large: ${timeDifference}s > ${MetricManager.MAX_TIME_GAP}s ` +
        `(performance data for this cycle will be skipped)`
      );
    } else {
      this.timeGapTooLarge = false;
    }
  }

  /**
   * Loads current metrics from a string input.
   * @param data - The current metric data in string format.
   */
  loadCurrentMetrics(data: string): void {
    this.currentMetrics = MetricAdapter.parseMetrics(data);
    this.buildIdToNameMap();
    this.cache = {}; // Invalidate cache
  }

  getResetKeys(): string[] {
    return Array.from(this.currentResetKeys);
  }

  private extractLabels(metricName: string): Record<string, string> {
    const labels: Record<string, string> = {};
    const labelRegex = /(\w+)="([^"]+)"/g;
    let match;
    while ((match = labelRegex.exec(metricName)) !== null) {
      labels[match[1]] = match[2];
    }
    return labels;
  }

  private buildIdToNameMap(): void {
    this.idToNameMap = {};

    for (const subsystemKey in METRICS_CONFIG) {
      const config = METRICS_CONFIG[subsystemKey];
      if (config.metadataMetricName) {
        const metadataMetrics = this.currentMetrics.filter(metric =>
          metric.name.startsWith(config.metadataMetricName!)
        );

        this.idToNameMap[subsystemKey] = {};

        metadataMetrics.forEach(metric => {
          const labels = this.extractLabels(metric.name);

          let idValue: string | undefined;
          let nameValue: string | undefined;

          if (config.idExtractor) {
            idValue = config.idExtractor(labels);
          } else if (config.idLabels) {
            for (const idLabel of config.idLabels) {
              if (labels[idLabel]) {
                idValue = labels[idLabel];
                break;
              }
            }
          }

          if (config.nameExtractor) {
            nameValue = config.nameExtractor(labels);
          } else if (config.nameLabel && labels[config.nameLabel]) {
            nameValue = labels[config.nameLabel];
          }

          if (idValue && nameValue) {
            this.idToNameMap[subsystemKey][idValue] = nameValue;
          }
        });
      }
    }
  }


  /**
   * Generates structured output for metrics by metric group and timestamp.
   * @param groupKey - Key of the metric group.
   * @param timestamp - Timestamp for the metric data.
   * @returns Generated metrics output.
   */
  private generateMetricsOutput(groupKey: keyof typeof METRICS_CONFIG, timestamp: number): Record<string, any> {
    // Skip if data is not valid or time gap is too large
    if (!this.hasValidData()) {
      this.logger.debug(`Skipping metrics generation for ${groupKey} due to time gap being too large`, 2);
      return { ceph: { [METRICS_CONFIG[groupKey].outputName]: {} } };
    }

    const config = METRICS_CONFIG[groupKey];
    const output: Record<string, any> = { ceph: { [config.outputName]: {} } };

    // Iterate through current metrics that match the pattern in config
    this.currentMetrics
      .filter(metric => config.metricPattern.test(metric.name))
      .forEach(currentMetric => {
        const labels = this.extractLabels(currentMetric.name);
        let name = '';
        let hash = '';
        let idValue: string | undefined;
        let nameValue: string | undefined;

        if (config.idExtractor) {
          idValue = config.idExtractor(labels);
        } else if (config.idLabels) {
          for (const idLabel of config.idLabels) {
            if (labels[idLabel]) {
              idValue = labels[idLabel];
              break;
            }
          }
        }

        if (config.nameExtractor) {
          nameValue = config.nameExtractor(labels);
        } else if (config.nameLabel && labels[config.nameLabel]) {
          nameValue = labels[config.nameLabel];
        } else if (idValue) {
          nameValue = this.idToNameMap[groupKey]?.[idValue];
        } else if (config.outputName === 'system') {
          nameValue = 'system';
        }

        if (!nameValue) {
          this.logger.debug(`Empty nameValue: ${JSON.stringify(labels)}, ${JSON.stringify(currentMetric)}`, 3);
          return;
        }

        name = nameValue;

        hash = UtilityFunctions.createHashKey(`${this.props.data.hostcfg_id}.${groupKey}.${name}`);

        if (!output.ceph[config.outputName][hash]) {
          output.ceph[config.outputName][hash] = {};
        }
        if (!output.ceph[config.outputName][hash][timestamp]) {
          output.ceph[config.outputName][hash][timestamp] = {};
        }

        const metricName = currentMetric.name.replace(/{.*}/, '');
        const displayMetricName = config.renameMap?.[metricName];

        // Check if displayMetricName is in list (see metricsConfig.ts)
        if (displayMetricName) {
          const previousMetric = this.previousMetrics.find(m => m.name === currentMetric.name);
          let value: number | null;

          if (currentMetric.type === 'counter') {
            // Counter metrics REQUIRE a previous reading to compute a rate.
            // Without it we have no way to convert raw cumulative into a per-second
            // rate, so we MUST return null instead of falling back to the raw value
            // (which would then appear as a huge spurious spike, especially after
            // OSD-level aggregation in getPerfs).
            if (!previousMetric) {
              this.logAnomaly(
                `missing previous sample for counter ${metricName} ` +
                `(${currentMetric.name}): current raw=${currentMetric.value} ` +
                `would be reported as a rate; returning null (gap) instead. ` +
                `Typical causes: newly-added OSD/pool, changed labels, ` +
                `or first cycle after a previousMetrics reset.`
              );
              value = null;
            } else if (this.previousResetKeys.has(currentMetric.name)) {
              this.logAnomaly(
                `post-reset suppression for counter ${metricName} ` +
                `(${currentMetric.name}): current=${currentMetric.value}, previous=${previousMetric.value}; ` +
                `returning null (gap) because previous baseline came from a reset cycle.`
              );

              if (currentMetric.value <= previousMetric.value) {
                this.currentResetKeys.add(currentMetric.name);
              }

              value = null;
            } else if (previousMetric.value === 0 && currentMetric.value > 0) {
              this.logAnomaly(
                `zero-baseline suppression for counter ${metricName} ` +
                `(${currentMetric.name}): current=${currentMetric.value}, previous=0; ` +
                `returning null (gap) because a zero previous baseline cannot be trusted as a rate baseline.`
              );
              value = null;
            } else if (!displayMetricName.includes("resp")) {
              // Counter without latency
              this.logger.debug(`Calculating counter difference for metric: ${metricName} - ${displayMetricName}`, 3);
              this.logger.debug(`Previous Value: ${previousMetric.value}, Current Value: ${currentMetric.value}`, 3);
              if (currentMetric.value < previousMetric.value) {
                this.currentResetKeys.add(currentMetric.name);
              }
              value = this.calculateCounterDifference(currentMetric.value, previousMetric.value, metricName);
              this.logger.debug(`Calculated Value: ${value}`, 3);
            } else {
              // Latency-based counter (response time). Needs the sum partner of
              // the histogram (_sum) on both sides; absence of either side has
              // the same root cause/risk as a missing count partner above.
              const metricToFind = currentMetric.name.replace(/_count(?={)/, '_sum');
              const sumMetric = this.currentMetrics.find(m => m.name === metricToFind);
              const previousSumMetric = this.previousMetrics.find(m => m.name === metricToFind);

              if (sumMetric && previousSumMetric) {
                if (this.previousResetKeys.has(currentMetric.name) || this.previousResetKeys.has(metricToFind)) {
                  this.logAnomaly(
                    `post-reset suppression for latency ${metricName} ` +
                    `(${currentMetric.name}): currentSum=${sumMetric.value}, previousSum=${previousSumMetric.value}, ` +
                    `currentCount=${currentMetric.value}, previousCount=${previousMetric.value}; ` +
                    `returning null (gap) because previous baseline came from a reset cycle.`
                  );

                  if (sumMetric.value <= previousSumMetric.value || currentMetric.value <= previousMetric.value) {
                    this.currentResetKeys.add(currentMetric.name);
                    this.currentResetKeys.add(metricToFind);
                  }

                  value = null;
                } else if (
                  (previousMetric.value === 0 && currentMetric.value > 0) ||
                  (previousSumMetric.value === 0 && sumMetric.value > 0)
                ) {
                  this.logAnomaly(
                    `zero-baseline suppression for latency ${metricName} ` +
                    `(${currentMetric.name}): currentSum=${sumMetric.value}, previousSum=${previousSumMetric.value}, ` +
                    `currentCount=${currentMetric.value}, previousCount=${previousMetric.value}; ` +
                    `returning null (gap) because a zero previous baseline cannot be trusted.`
                  );
                  value = null;
                } else {
                  this.logger.debug(`Calculating latency average for metric: ${metricName}`, 3);
                  this.logger.debug(`Current Sum: ${sumMetric.value}, Previous Sum: ${previousSumMetric.value}`, 3);
                  this.logger.debug(`Current Count: ${currentMetric.value}, Previous Count: ${previousMetric.value}`, 3);
                  if (sumMetric.value < previousSumMetric.value || currentMetric.value < previousMetric.value) {
                    this.currentResetKeys.add(currentMetric.name);
                    this.currentResetKeys.add(metricToFind);
                  }
                  value = this.calculateLatencyAverage(
                    sumMetric.value,
                    previousSumMetric.value,
                    currentMetric.value,
                    previousMetric.value,
                    metricName
                  );

                  if (value != null) {
                    if (groupKey === 'volume') {
                      value /= 1_000_000;
                    } else {
                      value *= 1_000;
                    }
                  }

                  this.logger.debug(`Calculated Latency Average Value: ${value}`, 3);
                }
              } else {
                this.logAnomaly(
                  `missing sum partner for latency counter ${metricName} ` +
                  `(${currentMetric.name}): currentSum=${sumMetric?.value ?? 'undef'}, ` +
                  `previousSum=${previousSumMetric?.value ?? 'undef'}; ` +
                  `returning null (gap) instead of raw count.`
                );
                value = null;
              }
            }
          } else {
            // Gauge: the scraped value IS the value (no rate calculation).
            value = currentMetric.value;
          }

          output.ceph[config.outputName][hash][timestamp][displayMetricName] = value;
          output.ceph[config.outputName][hash][timestamp]["label"] = name;

          // Apply additional derived metrics if available
          this.applyDerivedMetrics(output.ceph[config.outputName][hash][timestamp]);
        }

      });
    return output;
  }

  /**
   * Calculates rate (per-second difference) for counter metrics.
   *
   * Note on counter reset vs overflow:
   * Ceph perf counters are uint64. A real 64-bit overflow is essentially impossible
   * (would require ~6e9 ops/s for 100 years on a single counter).
   * Therefore current < previous always indicates a daemon restart (OSD/RGW/MGR/...)
   * which resets internal counters to 0. Treating this as overflow and adding 2^64
   * produces astronomical spikes (~6.15e16 IOPS = 2^64/300).
   * On reset we conservatively return 0 (Prometheus rate() does the same).
   *
   * @param current - Current metric value.
   * @param previous - Previous metric value.
   * @param metricName - Metric name (for logging only).
   * @returns Calculated counter rate per second, 0 on reset or invalid input.
   */
  private calculateCounterDifference(current: number, previous: number, metricName: string = ''): number {
    // FIXME: 300 should be replaced with the actual time delta between samples
    // (already known from loadPreviousMetrics timeDifference). Hardcoding the
    // sample interval skews the rate when scrapes are missed or rescheduled.
    const sampleInterval = 300;

    // If values are identical, no change
    if (current === previous) {
      return 0;
    }

    // Counter reset (daemon restart) - return 0 instead of fabricating an overflow value.
    if (current < previous) {
      this.logger.debug(`Counter reset detected for ${metricName}: current=${current} < previous=${previous}; returning 0`, 3);
      // Always-on visibility: this is the upstream half of a typical
      // post-restart spike pattern. The next cycle will compute its rate
      // against the small post-reset baseline (=current here) - so when a
      // spike appears later, this entry tells support exactly where the
      // baseline came from.
      this.logAnomaly(
        `counter reset for ${metricName}: current=${current} < previous=${previous} ` +
        `(returning 0; next-cycle baseline will be raw=${current})`
      );
      return 0;
    }

    const difference = (current - previous) / sampleInterval;

    // Basic validity check - if the result is invalid, return 0
    if (isNaN(difference) || !isFinite(difference) || difference < 0) {
      this.logger.debug(`Invalid counter calculation for ${metricName}: current=${current}, previous=${previous}, result=${difference}`, 3);
      return 0;
    }

    // NOTE: high counter rate threshold log is intentionally disabled.
    // The 50_000 threshold was meaningful for IOPS counters but spams the
    // service log for *_bytes throughput counters (50k B/s = 50 KB/s is
    // perfectly normal background traffic). Keep the constant + this comment
    // so we can re-enable per-counter-type if needed; in practice the
    // counter-reset / missing-previous logs are far more actionable.
    //
    // if (difference > MetricManager.ANOMALY_RATE_THRESHOLD) {
    //   this.logAnomaly(
    //     `high counter rate ${metricName}: rate=${difference.toFixed(2)} ops/s` +
    //     `, current=${current}, previous=${previous}, delta=${current - previous}` +
    //     `, interval=${sampleInterval}s`
    //   );
    // }

    return difference;
  }

  /**
   * Calculates average latency from a Ceph histogram-style counter pair (sum / count).
   *
   * Counter resets are handled the same way as in calculateCounterDifference:
   * if either sum or count goes backwards, the daemon restarted, so we cannot
   * compute a meaningful latency for this interval and return null (caller skips it).
   *
   * @param currentSum - Current sum value (latency total).
   * @param previousSum - Previous sum value.
   * @param currentCount - Current count value (number of ops).
   * @param previousCount - Previous count value.
   * @param metricName - Metric name (for logging only).
   * @returns Calculated latency per op, or null when not computable / on reset.
   */
  private calculateLatencyAverage(
    currentSum: number,
    previousSum: number,
    currentCount: number,
    previousCount: number,
    metricName: string = ''
  ): number | null {
    // FIXME: same hardcoded interval issue as calculateCounterDifference.
    const sampleInterval = 300;

    // No change in count, latency cannot be calculated
    if (currentCount === previousCount) {
      return null;
    }

    // Counter reset on either sum or count means the daemon restarted - skip this sample.
    if (currentSum < previousSum || currentCount < previousCount) {
      this.logger.debug(
        `Counter reset detected for latency ${metricName}: sum ${previousSum}->${currentSum}, count ${previousCount}->${currentCount}; skipping`,
        3
      );
      // Always-on visibility: same rationale as in calculateCounterDifference.
      // Logged here separately because latency uses the sum/count pair so the
      // reset has a richer signature worth preserving.
      this.logAnomaly(
        `latency reset for ${metricName}: ` +
        `sum ${previousSum}->${currentSum}, count ${previousCount}->${currentCount} ` +
        `(returning null; next-cycle baseline will be raw sum=${currentSum} count=${currentCount})`
      );
      return null;
    }

    const effectiveSum = currentSum - previousSum;
    const effectiveCount = currentCount - previousCount;

    // Basic validity check
    if (effectiveCount <= 0 || !isFinite(effectiveSum)) {
      this.logger.debug(`Invalid effective values for ${metricName}: count=${effectiveCount}, sum=${effectiveSum}`, 3);
      return null;
    }

    // Calculate latency in seconds with sample interval adjustment
    const calculatedLatency = effectiveSum / effectiveCount / sampleInterval;

    // Validate result is valid
    if (isNaN(calculatedLatency) || !isFinite(calculatedLatency) || calculatedLatency < 0) {
      this.logger.debug(`Invalid latency calculation for ${metricName}: ${calculatedLatency}`, 3);
      return null;
    }

    // NOTE: high latency threshold log is intentionally disabled together
    // with the high counter rate log above - it shares the same noise
    // problem in practice. latency-reset entries cover the actionable case.
    //
    // if (calculatedLatency > MetricManager.ANOMALY_LATENCY_THRESHOLD_SEC) {
    //   this.logAnomaly(
    //     `high latency ${metricName}: avg=${calculatedLatency.toFixed(4)} s/op` +
    //     `, sum_delta=${effectiveSum}, count_delta=${effectiveCount}` +
    //     `, currentSum=${currentSum}, previousSum=${previousSum}` +
    //     `, currentCount=${currentCount}, previousCount=${previousCount}` +
    //     `, interval=${sampleInterval}s`
    //   );
    // }

    return calculatedLatency;
  }

  /**
   * Applies derived metrics calculations to a given metrics object.
   * @param  metrics - The metrics object to which derived calculations are added.
   */
  private applyDerivedMetrics(metrics: Record<string, any>): void {
    // Helper: a value is "present" only if it is defined AND not null. This
    // matters for counter rates that we now legitimately set to null when the
    // previous sample is missing - we must NOT propagate the partner as a
    // bogus derived value (e.g. io_rate = null + 100 = 100 in plain JS).
    const has = (v: any): boolean => v !== undefined && v !== null;

    if (has(metrics["capacity_free"]) && has(metrics["capacity_used"])) {
      metrics["capacity_total"] = parseFloat((metrics["capacity_free"] + metrics["capacity_used"]).toFixed(3));
    } else if (has(metrics["capacity_total"]) && has(metrics["capacity_used"])) {
      metrics["capacity_free"] = parseFloat((metrics["capacity_total"] - metrics["capacity_used"]).toFixed(3));
    }

    if (has(metrics["capacity_total"]) && has(metrics["capacity_used"])) {
      metrics["capacity_used_percent"] = metrics["capacity_total"] == 0
        ? 0
        : parseFloat(
          ((metrics["capacity_used"] / metrics["capacity_total"]) * 100).toFixed(3)
        );
    }

    if (has(metrics["slow_capacity_total"]) && has(metrics["slow_capacity_used"])) {
      metrics["slow_capacity_free"] = parseFloat((metrics["slow_capacity_total"] - metrics["slow_capacity_used"]).toFixed(3));
    }

    if (has(metrics["wal_capacity_total"]) && has(metrics["wal_capacity_used"])) {
      metrics["wal_capacity_free"] = parseFloat((metrics["wal_capacity_total"] - metrics["wal_capacity_used"]).toFixed(3));
    }

    if (has(metrics["write"]) && has(metrics["read"])) {
      metrics["data_rate"] = parseFloat((metrics["write"] + metrics["read"]).toFixed(1));
    }

    if (has(metrics["write_io"]) && has(metrics["read_io"])) {
      metrics["io_rate"] = parseFloat((metrics["write_io"] + metrics["read_io"]).toFixed(0));
    }

    if (has(metrics["resp_t_r"]) && has(metrics["resp_t_w"])) {
      metrics["resp_t"] = parseFloat((metrics["resp_t_r"] + metrics["resp_t_w"]).toFixed(4));
    }

    if (has(metrics["io_rate"]) && has(metrics["data_rate"])) {
      metrics["block_size"] = metrics["io_rate"] === 0 ? 0 : UtilityFunctions.formatNumberByTypeAsNumber("float4", metrics["data_rate"] / metrics["io_rate"]);
    }

    if (has(metrics["read"]) && has(metrics["read_io"])) {
      metrics["block_size_r"] = metrics["read_io"] === 0 ? 0 : UtilityFunctions.formatNumberByTypeAsNumber("float4", metrics["read"] / metrics["read_io"]);
    }

    if (has(metrics["write"]) && has(metrics["write_io"])) {
      metrics["block_size_w"] = metrics["write_io"] === 0 ? 0 : UtilityFunctions.formatNumberByTypeAsNumber("float4", metrics["write"] / metrics["write_io"]);
    }

    if (has(metrics["total"]) && has(metrics["active"])) {
      const difference = parseInt(metrics["total"]) - parseInt(metrics["active"]);
      metrics["inactive"] = difference ? difference.toFixed(0) : 0;
    }

    if (has(metrics["active"]) && has(metrics["clean"])) {
      const difference = parseInt(metrics["active"]) - parseInt(metrics["clean"]);
      metrics["unclean"] = difference ? difference.toFixed(0) : 0;
    }

    if (has(metrics["inodes"]) && has(metrics["inodes_pinned"])) {
      metrics["inodes_free"] = parseFloat((metrics["inodes"] - metrics["inodes_pinned"]).toFixed(3));
    }
  }

  /**
   * Generates architecture (arch) data for metrics.
   * @param parents - List of parent IDs.
   * @param timestamp - Timestamp of the arch data.
   * @param nodes_host - Ceph nodes from config
   * @returns Generated arch data array.
   */
  public getArch(parents: string[], timestamp: number, nodes_host: string | null): any[] {
    if (!this.hasValidData()) {
      this.logger.debug("Skipping arch data generation due to time gap being too large", 2);
      return [{
        hostcfg_id: this.props.data.hostcfg_id,
        hw_type: this.props.data.microservice,
        item_id: this.props.data.hostcfg_id,
        label: this.props.data.hostalias,
        parents: [],
        subsystem: "device",
      }];
    }

    if (this.cache.archOutput) {
      return this.cache.archOutput;
    }

    const archOutput = [
      {
        hostcfg_id: this.props.data.hostcfg_id,
        hw_type: this.props.data.microservice,
        item_id: this.props.data.hostcfg_id,
        label: this.props.data.hostalias,
        parents: [],
        subsystem: "device",
      },
    ];

    for (const groupKey in METRICS_CONFIG) {
      const config = METRICS_CONFIG[groupKey as keyof typeof METRICS_CONFIG];
      const groupOutput = this.generateMetricsOutput(groupKey as keyof typeof METRICS_CONFIG, timestamp);

      Object.keys(groupOutput.ceph[config.outputName]).forEach(hashId => {
        const uniqueParents = Array.from(new Set([this.props.data.hostcfg_id, ...parents]));

        const label = groupOutput.ceph[config.outputName][hashId][timestamp]["label"];
        if (label) {
          if (groupKey === 'volume') {
            // Extract pool name from volume label (format: "pool::image")
            const separatorIndex = label.indexOf("::");
            const poolName = separatorIndex > 0 ? label.substring(0, separatorIndex) : null;
            if (poolName) {
              uniqueParents.push(UtilityFunctions.createHashKey(`${this.props.data.hostcfg_id}.pool.${poolName}`))
            }
          }

          archOutput.push({
            item_id: hashId,
            label: label,
            hw_type: this.props.data.microservice,
            subsystem: config.outputName,
            parents: uniqueParents,
            hostcfg_id: '',
          });
        } else {
          this.logger.debug(`Label is missing for group: ${config.groupName}`, 3);
        }
      });
    }
    this.cache.archOutput = archOutput;
    return archOutput;
  }

  /**
   * Generates performance data for metrics.
   * @param timestamp - Timestamp for the performance data.
   * @returns Generated performance data.
   */
  public getPerfs(timestamp: number): any {
    if (!this.hasValidData()) {
      this.logger.debug("Skipping performance data generation due to time gap being too large", 2);
      return { ceph: {} };
    }

    if (this.cache.perfsOutput) {
      return this.cache.perfsOutput;
    }

    const perfsOutput: Record<string, any> = { ceph: {} };
    let osdAggregate: Record<string, number> = {};

    for (const groupKey in METRICS_CONFIG) {
      const groupPerf = this.generateMetricsOutput(groupKey as keyof typeof METRICS_CONFIG, timestamp);
      perfsOutput.ceph = { ...perfsOutput.ceph, ...groupPerf.ceph };

      // If group is OSD, agregate metrcis for Device
      if (groupKey === 'osd') {
        for (const hashId in groupPerf.ceph[METRICS_CONFIG[groupKey].outputName]) {
          const hashData = groupPerf.ceph[METRICS_CONFIG[groupKey].outputName][hashId][timestamp];
          for (const metricName in hashData) {
            if (metricName !== "label") {
              osdAggregate[metricName] = (osdAggregate[metricName] || 0) + hashData[metricName];
            }
          }
        }
      }
    }

    // Add to device block
    if (Object.keys(osdAggregate).length > 0) {
      perfsOutput.ceph["device"] = {
        [this.props.data.hostcfg_id]: {
          [timestamp]: osdAggregate
        }
      };
    }

    // Remove some keys
    for (const outputName in perfsOutput.ceph) {
      const outputGroup = perfsOutput.ceph[outputName];
      for (const hashId in outputGroup) {
        const hashData = outputGroup[hashId];
        for (const timestampKey in hashData) {
          const metricData = hashData[timestampKey];
          if ('label' in metricData) {
            delete metricData['label'];
          }
        }
      }
    }
    this.cache.perfsOutput = perfsOutput;
    return perfsOutput;
  }

  /**
 * Retrieves health status based on metrics.
 * @returns Health status data and summary.
 */
  public getHealthStatus(): { data: Record<string, any>; status: HealthStatusItem } {
    if (this.cache.healthStatusOutput) {
      return this.cache.healthStatusOutput;
    }

    const evaluation = evaluateHealthStatus(this.currentMetrics, this.props, {
      timeGapTooLarge: this.timeGapTooLarge,
    });

    const data =
      evaluation.errorMessages.length > 0
        ? evaluation.errorMessages.join(', ')
        : 'Optimal';

    const result = {
      data: {
        [this.props.data.hostcfg_id]: {
          health_status_data: {
            overview: evaluation.overview,
          },
        },
      },
      status: {
        label: '',
        item_id: this.props.data.hostcfg_id,
        status: evaluation.calculatedStatus,
        data,
      } as unknown as HealthStatusItem,
    };

    this.cache.healthStatusOutput = result;
    return result;
  }

  /**
   * Retrieves configuration data for metrics.
   * @param timestamp - Timestamp for the performance data.
   * @returns Configuration data for pools, OSDs, and monitors.
  */
  public getConfiguration(timestamp: number, nodes_host: string | null): Record<string, any> {
    if (!this.hasValidData()) {
      this.logger.debug("Skipping configuration data generation due to time gap being too large", 2);
      return {
        [this.props.data.hostcfg_id]: {
          conf: { pool: [], osd: [], mon: [], rgw: [], mgr: [] },
          capacity_free: 0,
          capacity_total: 0,
          capacity_used: 0,
          version: "",
          ip_address: nodes_host !== null ? nodes_host : "",
          node_name: this.props.data.hostalias
        }
      };
    }

    const configurationOutput: { pool: Array<Record<string, any>>; osd: Array<Record<string, any>>; mon: Array<Record<string, any>>; rgw: Array<Record<string, any>>; mgr: Array<Record<string, any>> } = { pool: [], osd: [], mon: [], rgw: [], mgr: [] };

    // Retrieve archival data
    const archData = this.getArch([this.props.data.hostcfg_id], timestamp, nodes_host);

    // Function to create a map from label to item_id for a specific section
    const createLabelToItemIdMap = (archData: any[], section: string): Record<string, string> => {
      return archData.reduce((acc: Record<string, string>, item: any) => {
        if (item.label && item.item_id && item.subsystem === section) {
          acc[item.label] = item.item_id;
        }
        return acc;
      }, {});
    };

    // Retrieve performance data
    const perfData = this.getPerfs(timestamp);

    // Create new objects for each section using item_id as key
    const poolById: Record<string, any> = {};
    const osdById: Record<string, any> = {};
    const rgwById: Record<string, any> = {};
    const mgrById: Record<string, any> = {};

    // Process metrics
    this.currentMetrics.forEach(metric => {
      const metricName = metric.name.split('{')[0];

      // Extract labels from the metric
      const labels: Record<string, string> = {};
      const labelRegex = /(\w+)="([^"]+)"/g;
      let match;
      while ((match = labelRegex.exec(metric.name)) !== null) {
        labels[match[1]] = match[2];
      }

      // Iterate over each section in CONFIG_MAPPING
      for (const [section, config] of Object.entries(CONFIG_MAPPING)) {
        if (config.metricPattern.test(metricName)) {
          if (!configurationOutput[section]) {
            configurationOutput[section] = [];
          }

          if (section === 'pool') {
            const poolId = labels.pool_id;

            // search in metadata
            const poolName = labels.name || this.findMetricLabelsByPatternAndPoolId(this.currentMetrics, config.metricPattern, poolId)?.name;

            if (poolId && poolName) {
              // Find or create pool data
              let poolData = configurationOutput.pool.find(pool => pool.pool_id === poolId);

              if (!poolData) {
                poolData = { pool_id: poolId, name: poolName };
                configurationOutput.pool.push(poolData);
              }
              // Assign item_id from archival data
              const itemId = createLabelToItemIdMap(archData, 'pool')[poolName];

              if (!itemId) {
                this.logger.debug(`Not found itemId by pool name: ${poolName} and metric ${metricName}`, 3);
              }

              poolData.item_id = itemId || UtilityFunctions.createHashKey(`${this.props.data.hostcfg_id}.pool.${poolName}`);

              // Add additional properties
              const renameKey = config.renameMap[metricName];
              if (typeof renameKey === 'string') {
                poolData[renameKey] = metric.value;
              } else if (typeof renameKey === 'object') {
                Object.keys(renameKey).forEach(key => {
                  if (labels[key] !== undefined) {
                    poolData[renameKey[key]] = labels[key];
                  }
                });
              }

              // Calculate 'inactive' and 'unclean' if necessary values exist
              if (poolData.sum !== undefined && poolData.active_pgs !== undefined) {
                poolData.inactive = Math.round(poolData.sum - poolData.active_pgs);
              }
              if (poolData.active_pgs !== undefined && poolData.clean_pgs !== undefined) {
                poolData.unclean = Math.round(poolData.active_pgs - poolData.clean_pgs);
              }

              // Add to poolById if item_id exists
              if (poolData.item_id) {
                poolById[poolData.item_id] = { ...poolData };
              }
            }
          }

          if (section === 'osd' || section === 'mon' || section === 'rgw' || section === 'mgr') {
            const componentData: Record<string, any> = {};

            // Add properties from labels
            Object.keys(config.renameMap).forEach(labelKey => {
              let value = labels[labelKey];
              const mappedKey = config.renameMap[labelKey];

              if (labelKey === 'ceph_version' && value) {
                value = value.replace(/\s*\([^)]*\)/g, ''); // Clean version string
              }

              if (value !== undefined) {
                componentData[mappedKey] = value;
              }
            });

            // Assign item_id from archival data
            const cephDaemon = componentData['ceph_daemon'];
            const itemId = cephDaemon ? createLabelToItemIdMap(archData, section)[cephDaemon] : undefined;
            componentData['item_id'] = itemId || '';

            if (Object.keys(componentData).length > 0) {
              configurationOutput[section].push(componentData);

              // Add to respective byId object if item_id exists
              if (componentData.item_id) {
                switch (section) {
                  case 'osd':
                    osdById[componentData.item_id] = { ...componentData };
                    break;
                  case 'rgw':
                    rgwById[componentData.item_id] = { ...componentData };
                    break;
                  case 'mgr':
                    mgrById[componentData.item_id] = { ...componentData };
                    break;
                }
              }
            }
          }
        }
      }
    });

    // Extract system capacity metrics
    const systemMetrics = Object.values(perfData.ceph?.system)
      .flatMap(innerObject => Object.values(innerObject))[0] || {};
    const capacityFree = systemMetrics['capacity_free'] || 0;
    const capacityTotal = systemMetrics['capacity_total'] || 0;
    const capacityUsed = systemMetrics['capacity_used'] || 0;

    // Generate pool-specific capacity metrics
    const poolMetricsOutput: Record<string, any> = {};
    const poolPerfData = perfData.ceph?.pool || {};
    for (const poolHash in poolPerfData) {
      const poolMetrics = poolPerfData[poolHash]?.[timestamp] || {};
      poolMetricsOutput[poolHash] = {
        capacity_free: poolMetrics['capacity_free'] || 0,
        capacity_total: poolMetrics['capacity_total'] || 0,
        capacity_used: poolMetrics['capacity_used'] || 0,
      };
    }
    // OSD capacity
    const osdPerfData = perfData.ceph?.osd || {};
    for (const poolHash in osdPerfData) {
      const poolMetrics = osdPerfData[poolHash]?.[timestamp] || {};
      poolMetricsOutput[poolHash] = {
        capacity_free: poolMetrics['capacity_free'] || 0,
        capacity_total: poolMetrics['capacity_total'] || 0,
        capacity_used: poolMetrics['capacity_used'] || 0,
      };
    }

    // Gather unique values for version and IP
    const uniqueVersions = new Set<string>();
    const uniqueIPs = new Set<string>();

    // Collect from all sections
    Object.values(configurationOutput).forEach(components => {
      components.forEach(component => {
        if (component.ceph_version) {
          uniqueVersions.add(component.ceph_version);
        }
        if (component.public_addr) {
          uniqueIPs.add(component.public_addr);
        }
      });
    });

    // Convert sets to comma-separated strings
    const version = Array.from(uniqueVersions).join(', ');
    const ip = Array.from(uniqueIPs).join(', ');
    const nodesOutput: Record<string, any> = {};

    // Return the final configuration output
    return {
      [this.props.data.hostcfg_id]: {
        conf: configurationOutput,
        capacity_free: capacityFree,
        capacity_total: capacityTotal,
        capacity_used: capacityUsed,
        version,
        ip_address: nodes_host !== null ? nodes_host : ip,
        node_name: this.props.data.hostalias
      },
      ...poolMetricsOutput, // Include pool-specific metrics
      ...poolById, // Add pool objects by item_id
      ...osdById, // Add OSD objects by item_id
      ...rgwById, // Add RGW objects by item_id
      ...mgrById, // Add MGR objects by item_id
    };
  }

  /**
   * Finds the labels of the first Metric that matches the given pattern and pool_id.
   * @param currentMetrics - Array of Metric objects.
   * @param metricPattern - Regular expression to match metric names.
   * @param poolId - The specific pool_id to filter by.
   * @returns An object with all labels of the matching Metric, or null if no match is found.
   */
  private findMetricLabelsByPatternAndPoolId(
    currentMetrics: Metric[],
    metricPattern: RegExp,
    poolId: string
  ): Record<string, string> | null {
    for (const metric of currentMetrics) {
      // Match metric name to the pattern
      if (!metricPattern.test(metric.name)) continue;

      // Extract labels from the metric name
      const labelMatch = metric.name.match(/\{([^}]*)\}/);
      if (!labelMatch) continue;

      const labels = labelMatch[1]
        .split(',')
        .reduce<Record<string, string>>((acc, label) => {
          const [key, val] = label.split('=').map((s) => s.trim().replace(/"/g, ''));
          acc[key] = val;
          return acc;
        }, {});

      // Check if the pool_id matches
      if (labels.pool_id === poolId) {
        return labels; // Return all labels as an object
      }
    }

    return null; // Return null if no matching metric is found
  }
}
