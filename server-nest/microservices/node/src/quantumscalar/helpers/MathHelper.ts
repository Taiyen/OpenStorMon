/**
 * Math Helper for Quantum Scalar
 * Common mathematical operations and calculations
 */

/**
 * Math Helper class for Quantum Scalar operations
 */
export class MathHelper {
  /**
   * Default precision for calculations
   */
  private static readonly DEFAULT_PRECISION = 2;

  /**
   * Round to specified decimal places
   */
  public static roundTo(value: number, decimals: number = MathHelper.DEFAULT_PRECISION): number {
    return Math.round(value * Math.pow(10, decimals)) / Math.pow(10, decimals);
  }

  /**
   * Calculate percentage
   */
  public static calculatePercentage(
    numerator: number,
    denominator: number,
    precision: number = MathHelper.DEFAULT_PRECISION
  ): number {
    if (denominator === 0) return 0;
    return MathHelper.roundTo((numerator / denominator) * 100, precision);
  }

  /**
   * Calculate utilization level
   */
  public static calculateUtilizationLevel(percentage: number): 'low' | 'medium' | 'high' {
    if (percentage < 50) return 'low';
    if (percentage < 80) return 'medium';
    return 'high';
  }

  /**
   * Calculate capacity utilization
   */
  public static calculateCapacityUtilization(
    used: number,
    total: number,
    precision: number = 1
  ): number {
    if (total === 0) return 0;
    return MathHelper.roundTo((used / total) * 100, precision);
  }

  /**
   * Calculate average
   */
  public static calculateAverage(
    values: readonly (number | null | undefined)[],
    precision: number = MathHelper.DEFAULT_PRECISION
  ): number {
    const validValues = values.filter(v => v !== null && v !== undefined) as number[];

    if (validValues.length === 0) return 0;

    const sum = validValues.reduce((acc, val) => acc + val, 0);
    return MathHelper.roundTo(sum / validValues.length, precision);
  }

  /**
   * Calculate sum
   */
  public static calculateSum(values: readonly (number | null | undefined)[]): number {
    const validValues = values.filter(v => v !== null && v !== undefined) as number[];
    return validValues.reduce((acc, val) => acc + val, 0);
  }

  /**
   * Calculate throughput in MB/s
   */
  public static calculateThroughput(
    dataInMB: number,
    timeInSeconds: number,
    precision: number = MathHelper.DEFAULT_PRECISION
  ): number {
    if (timeInSeconds === 0) return 0;
    return MathHelper.roundTo(dataInMB / timeInSeconds, precision);
  }

  /**
   * Calculate throughput in GB/s
   */
  public static calculateThroughputGB(
    dataInMB: number,
    timeInSeconds: number,
    precision: number = MathHelper.DEFAULT_PRECISION
  ): number {
    if (timeInSeconds === 0) return 0;
    return MathHelper.roundTo((dataInMB / 1024) / timeInSeconds, precision);
  }

  /**
   * Clamp value between min and max
   */
  public static clamp(value: number, min: number, max: number): number {
    return Math.min(Math.max(value, min), max);
  }

  /**
   * Check if value is a valid number
   */
  public static isValidNumber(value: any): value is number {
    return typeof value === 'number' && !isNaN(value) && isFinite(value);
  }

  /**
   * Sanitize number value
   */
  public static sanitizeNumber(value: any, fallback: number = 0): number {
    if (MathHelper.isValidNumber(value)) {
      return value;
    }
    return fallback;
  }

  /**
   * Calculate growth rate percentage
   */
  public static calculateGrowthRate(
    current: number,
    previous: number,
    precision: number = MathHelper.DEFAULT_PRECISION
  ): number {
    if (previous === 0) return 0;
    return MathHelper.roundTo(((current - previous) / previous) * 100, precision);
  }

  /**
   * Calculate compound annual growth rate (CAGR)
   */
  public static calculateCAGR(
    initialValue: number,
    finalValue: number,
    years: number,
    precision: number = MathHelper.DEFAULT_PRECISION
  ): number {
    if (years <= 0 || initialValue <= 0) return 0;
    const cagr = Math.pow(finalValue / initialValue, 1 / years) - 1;
    return MathHelper.roundTo(cagr * 100, precision);
  }

  /**
   * Calculate moving average
   */
  public static calculateMovingAverage(
    values: number[],
    windowSize: number,
    precision: number = MathHelper.DEFAULT_PRECISION
  ): number[] {
    if (windowSize <= 0 || values.length === 0) return [];

    const result: number[] = [];

    for (let i = 0; i < values.length; i++) {
      const start = Math.max(0, i - windowSize + 1);
      const window = values.slice(start, i + 1);
      const average = MathHelper.calculateAverage(window, precision);
      result.push(average);
    }

    return result;
  }

  /**
   * Calculate standard deviation
   */
  public static calculateStandardDeviation(
    values: number[],
    precision: number = MathHelper.DEFAULT_PRECISION
  ): number {
    if (values.length === 0) return 0;

    const mean = MathHelper.calculateAverage(values);
    const squaredDifferences = values.map(value => Math.pow(value - mean, 2));
    const variance = MathHelper.calculateAverage(squaredDifferences);
    const standardDeviation = Math.sqrt(variance);

    return MathHelper.roundTo(standardDeviation, precision);
  }

  /**
   * Calculate median
   */
  public static calculateMedian(values: number[]): number {
    if (values.length === 0) return 0;

    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);

    if (sorted.length % 2 === 0) {
      return (sorted[middle - 1] + sorted[middle]) / 2;
    } else {
      return sorted[middle];
    }
  }

  /**
   * Calculate mode (most frequent value)
   */
  public static calculateMode(values: number[]): number {
    if (values.length === 0) return 0;

    const frequency: Record<number, number> = {};
    let maxFrequency = 0;
    let mode = values[0];

    for (const value of values) {
      frequency[value] = (frequency[value] || 0) + 1;
      if (frequency[value] > maxFrequency) {
        maxFrequency = frequency[value];
        mode = value;
      }
    }

    return mode;
  }

  /**
   * Convert bytes to human readable format
   */
  public static bytesToHumanReadable(bytes: number, precision: number = 2): string {
    const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
    let size = bytes;
    let unitIndex = 0;

    while (size >= 1024 && unitIndex < units.length - 1) {
      size /= 1024;
      unitIndex++;
    }

    return `${MathHelper.roundTo(size, precision)} ${units[unitIndex]}`;
  }

  /**
   * Convert human readable format to bytes
   */
  public static humanReadableToBytes(humanReadable: string): number {
    const units: Record<string, number> = {
      'B': 1,
      'KB': 1024,
      'MB': 1024 * 1024,
      'GB': 1024 * 1024 * 1024,
      'TB': 1024 * 1024 * 1024 * 1024,
      'PB': 1024 * 1024 * 1024 * 1024 * 1024
    };

    const match = humanReadable.match(/^([\d.]+)\s*([A-Z]+)$/i);
    if (!match) return 0;

    const value = parseFloat(match[1]);
    const unit = match[2].toUpperCase();
    const multiplier = units[unit] || 1;

    return value * multiplier;
  }

  /**
   * Calculate time difference in seconds
   */
  public static calculateTimeDifferenceSeconds(time1: string, time2: string): number {
    const date1 = new Date(time1);
    const date2 = new Date(time2);
    return Math.abs(date2.getTime() - date1.getTime()) / 1000;
  }

  /**
   * Calculate time difference in minutes
   */
  public static calculateTimeDifferenceMinutes(time1: string, time2: string): number {
    return MathHelper.calculateTimeDifferenceSeconds(time1, time2) / 60;
  }

  /**
   * Calculate time difference in hours
   */
  public static calculateTimeDifferenceHours(time1: string, time2: string): number {
    return MathHelper.calculateTimeDifferenceSeconds(time1, time2) / 3600;
  }

  /**
   * Calculate time difference in days
   */
  public static calculateTimeDifferenceDays(time1: string, time2: string): number {
    return MathHelper.calculateTimeDifferenceSeconds(time1, time2) / 86400;
  }
}