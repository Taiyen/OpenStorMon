/**
 * Math Helper Class
 *
 * Centralized mathematical calculations with error handling and proper rounding
 */

/**
 * MathHelper class for safe mathematical operations
 */
export class MathHelper {

  /**
   * Default precision for decimal rounding
   */
  private static readonly DEFAULT_PRECISION = 2;

  /**
   * Calculate percentage with safe division by zero handling
   *
   * @param numerator - The numerator value
   * @param denominator - The denominator value
   * @param precision - Number of decimal places (default: 2)
   * @returns Percentage value rounded to specified precision
   */
  public static calculatePercentage(
    numerator: number,
    denominator: number,
    precision: number = this.DEFAULT_PRECISION
  ): number {
    if (denominator === 0 || !this.isValidNumber(denominator)) {
      return 0;
    }

    if (!this.isValidNumber(numerator)) {
      return 0;
    }

    const percentage = (numerator / denominator) * 100;
    return this.roundTo(percentage, precision);
  }

  /**
   * Calculate utilization level based on percentage
   *
   * @param percentage - The utilization percentage
   * @returns Utilization level category
   */
  public static calculateUtilizationLevel(percentage: number): 'low' | 'medium' | 'high' {
    if (percentage >= 90) return 'high';
    if (percentage >= 70) return 'medium';
    return 'low';
  }

  /**
   * Calculate average from array of numbers with null/undefined handling
   *
   * @param values - Array of numbers (can contain null/undefined)
   * @param precision - Number of decimal places (default: 2)
   * @returns Average value rounded to specified precision
   */
  public static calculateAverage(
    values: readonly (number | null | undefined)[],
    precision: number = this.DEFAULT_PRECISION
  ): number {
    const validValues = values.filter(this.isValidNumber);

    if (validValues.length === 0) {
      return 0;
    }

    const sum = validValues.reduce((acc, val) => acc + val, 0);
    const average = sum / validValues.length;

    return this.roundTo(average, precision);
  }

  /**
   * Calculate sum from array of numbers with null/undefined handling
   *
   * @param values - Array of numbers (can contain null/undefined)
   * @returns Sum of valid numbers
   */
  public static calculateSum(values: readonly (number | null | undefined)[]): number {
    const validValues = values.filter(this.isValidNumber);
    return validValues.reduce((acc, val) => acc + val, 0);
  }

  /**
   * Calculate throughput (MB/s) with safe division
   *
   * @param dataInMB - Total data in megabytes
   * @param timeInSeconds - Time duration in seconds
   * @param precision - Number of decimal places (default: 2)
   * @returns Throughput in MB/s
   */
  public static calculateThroughput(
    dataInMB: number,
    timeInSeconds: number,
    precision: number = this.DEFAULT_PRECISION
  ): number {
    if (timeInSeconds === 0 || !this.isValidNumber(timeInSeconds)) {
      return 0;
    }

    if (!this.isValidNumber(dataInMB)) {
      return 0;
    }

    const throughput = dataInMB / timeInSeconds;
    return this.roundTo(throughput, precision);
  }

  /**
   * Calculate capacity utilization with bounds checking
   *
   * @param used - Used capacity
   * @param total - Total capacity
   * @param precision - Number of decimal places (default: 1)
   * @returns Utilization percentage (0-100)
   */
  public static calculateCapacityUtilization(
    used: number,
    total: number,
    precision: number = 1
  ): number {
    const percentage = this.calculatePercentage(used, total, precision);
    // Ensure percentage is within 0-100 range
    return Math.min(100, Math.max(0, percentage));
  }

  /**
   * Round number to specified decimal places
   *
   * @param value - Number to round
   * @param precision - Number of decimal places
   * @returns Rounded number
   */
  public static roundTo(value: number, precision: number): number {
    if (!this.isValidNumber(value)) {
      return 0;
    }

    const multiplier = Math.pow(10, precision);
    return Math.round(value * multiplier) / multiplier;
  }

  /**
   * Check if value is a valid number (not null, undefined, NaN, or Infinity)
   *
   * @param value - Value to check
   * @returns True if value is a valid number
   */
  public static isValidNumber(value: any): value is number {
    return typeof value === 'number' &&
      !isNaN(value) &&
      isFinite(value);
  }

  /**
   * Calculate delta between current and previous values
   *
   * @param current - Current value
   * @param previous - Previous value
   * @returns Delta value (current - previous)
   */
  public static calculateDelta(current: number, previous: number): number {
    if (!this.isValidNumber(current) || !this.isValidNumber(previous)) {
      return 0;
    }

    return current - previous;
  }

  /**
   * Calculate growth rate percentage
   *
   * @param current - Current value
   * @param previous - Previous value
   * @param precision - Number of decimal places (default: 2)
   * @returns Growth rate percentage
   */
  public static calculateGrowthRate(
    current: number,
    previous: number,
    precision: number = this.DEFAULT_PRECISION
  ): number {
    if (!this.isValidNumber(current) || !this.isValidNumber(previous) || previous === 0) {
      return 0;
    }

    const growthRate = ((current - previous) / previous) * 100;
    return this.roundTo(growthRate, precision);
  }

  /**
   * Calculate weighted average
   *
   * @param values - Array of value-weight pairs
   * @param precision - Number of decimal places (default: 2)
   * @returns Weighted average
   */
  public static calculateWeightedAverage(
    values: readonly { value: number; weight: number }[],
    precision: number = this.DEFAULT_PRECISION
  ): number {
    const validValues = values.filter(item =>
      this.isValidNumber(item.value) && this.isValidNumber(item.weight)
    );

    if (validValues.length === 0) {
      return 0;
    }

    const totalWeight = validValues.reduce((sum, item) => sum + item.weight, 0);

    if (totalWeight === 0) {
      return 0;
    }

    const weightedSum = validValues.reduce((sum, item) => sum + (item.value * item.weight), 0);
    const weightedAverage = weightedSum / totalWeight;

    return this.roundTo(weightedAverage, precision);
  }

  /**
   * Clamp value between min and max bounds
   *
   * @param value - Value to clamp
   * @param min - Minimum value
   * @param max - Maximum value
   * @returns Clamped value
   */
  public static clamp(value: number, min: number, max: number): number {
    if (!this.isValidNumber(value)) {
      return min;
    }

    return Math.min(max, Math.max(min, value));
  }

  /**
   * Convert bytes to megabytes
   *
   * @param bytes - Number of bytes
   * @param precision - Number of decimal places (default: 2)
   * @returns Megabytes
   */
  public static bytesToMB(bytes: number, precision: number = this.DEFAULT_PRECISION): number {
    if (!this.isValidNumber(bytes)) {
      return 0;
    }

    const mb = bytes / (1024 * 1024);
    return this.roundTo(mb, precision);
  }

  /**
   * Convert megabytes to gigabytes
   *
   * @param megabytes - Number of megabytes
   * @param precision - Number of decimal places (default: 2)
   * @returns Gigabytes
   */
  public static mbToGB(megabytes: number, precision: number = this.DEFAULT_PRECISION): number {
    if (!this.isValidNumber(megabytes)) {
      return 0;
    }

    const gb = megabytes / 1024;
    return this.roundTo(gb, precision);
  }

  /**
   * Normalize value to 0-1 range
   *
   * @param value - Value to normalize
   * @param min - Minimum value of the range
   * @param max - Maximum value of the range
   * @param precision - Number of decimal places (default: 3)
   * @returns Normalized value between 0 and 1
   */
  public static normalize(
    value: number,
    min: number,
    max: number,
    precision: number = 3
  ): number {
    if (!this.isValidNumber(value) || !this.isValidNumber(min) || !this.isValidNumber(max)) {
      return 0;
    }

    if (max === min) {
      return 0;
    }

    const normalized = (value - min) / (max - min);
    return this.roundTo(this.clamp(normalized, 0, 1), precision);
  }
}