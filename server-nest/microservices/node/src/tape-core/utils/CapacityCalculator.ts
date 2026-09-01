/**
 * Capacity Calculator for Tape Libraries
 * Unified capacity calculation logic for all tape library types
 */

import { TapeUtils } from './TapeUtils';

export interface CapacityCalculationOptions {
  defaultCapacityEstimate?: number;
  useLifetimeMetrics?: boolean;
  cartridgeCapacityField?: string;
  lifetimeMetricsField?: string;
  lifetimeMetricsUnit?: 'bytes' | 'mb';
  cartridgeStatusField?: string;
  assignedStatusValue?: string;
}

export interface CapacityAnalysisResult {
  totalNativeCapacityBytes: number;
  totalCompressedCapacityBytes: number;
  usedCapacityBytes: number;
  freeCapacityBytes: number;
  capacityUtilizationBytes: number;
  averageCompressionRatio: number;
  projectedFullDate: string;
  totalNativeCapacityTB: number;
  totalCompressedCapacityTB: number;
  usedCapacityTB: number;
  freeCapacityTB: number;
  cartridgeCount: number;
}

export class CapacityCalculator {

  private static readonly DEFAULT_OPTIONS: CapacityCalculationOptions = {
    defaultCapacityEstimate: 0.5,
    useLifetimeMetrics: true,
    cartridgeCapacityField: 'mediaType',
    lifetimeMetricsField: 'dataWrittenToCartridge',
    lifetimeMetricsUnit: 'mb',
    cartridgeStatusField: 'status',
    assignedStatusValue: 'assigned'
  };

  public static calculateByteCapacity(
    cartridges: any[],
    lifetimeMetrics: any[] = [],
    options: CapacityCalculationOptions = {}
  ): CapacityAnalysisResult {
    const opts = { ...this.DEFAULT_OPTIONS, ...options };

    //console.log(`[CapacityCalculator] Starting calculation with ${cartridges.length} cartridges and ${lifetimeMetrics.length} lifetime metrics`);
    //console.log(`[CapacityCalculator] Options:`, opts);

    // Check for duplicate lifetime metric values (potential data issue)
    const metricValues = lifetimeMetrics.map(lm => lm[opts.lifetimeMetricsField!]).filter(v => v !== undefined);
    const uniqueValues = [...new Set(metricValues)];
    if (uniqueValues.length < metricValues.length * 0.8) { // Less than 80% unique values
      console.warn(`[CapacityCalculator] WARNING: Potential data quality issue - only ${uniqueValues.length} unique values out of ${metricValues.length} lifetime metrics`);
      const valueCounts: Record<string, number> = {};
      metricValues.forEach(v => valueCounts[v] = (valueCounts[v] || 0) + 1);
      const duplicates = Object.entries(valueCounts).filter(([_, count]) => (count as number) > 1);
      console.warn(`[CapacityCalculator] Most common duplicate values:`, duplicates.slice(0, 5));
    }

    let totalNativeCapacityBytes = 0;
    let totalCompressedCapacityBytes = 0;
    let usedCapacityBytes = 0;
    let totalCompressionRatio = 0;
    let cartridgeCount = 0;

    for (const cartridge of cartridges) {
      const mediaType = cartridge[opts.cartridgeCapacityField!] || cartridge.type || 'L7';
      const capacity = TapeUtils.getLTOCapacity(mediaType);

      //console.log(`[CapacityCalculator] Cartridge ${cartridge.volser || cartridge.barcode || 'unknown'}: mediaType=${mediaType}, nativeCapacity=${capacity.native}, compressedCapacity=${capacity.compressed}`);

      totalNativeCapacityBytes += capacity.native;
      totalCompressedCapacityBytes += capacity.compressed;
      totalCompressionRatio += capacity.compressed / capacity.native;
      cartridgeCount++;

      let cartridgeUsedBytes = 0;

      if (opts.useLifetimeMetrics) {
        const cartridgeMetrics = lifetimeMetrics.find(lm =>
          lm.volser === cartridge.volser || lm.barcode === cartridge.barcode
        );

        if (cartridgeMetrics && cartridgeMetrics[opts.lifetimeMetricsField!]) {
          const rawValue = cartridgeMetrics[opts.lifetimeMetricsField!];
          cartridgeUsedBytes = opts.lifetimeMetricsUnit === 'mb'
            ? rawValue * 1024 * 1024
            : rawValue;

          //console.log(`[CapacityCalculator] Cartridge ${cartridge.volser || cartridge.barcode}: found lifetime metrics, rawValue=${rawValue} ${opts.lifetimeMetricsUnit}, usedBytes=${cartridgeUsedBytes}`);

          // Validate lifetime metrics - warn about suspicious values
          const rawValueTB = rawValue / 1024 / 1024; // Convert MB to TB for readability
          const capacityTB = capacity.native / (1024 ** 4);
          if (rawValueTB > capacityTB * 2) {
            console.warn(`[CapacityCalculator] WARNING: Cartridge ${cartridge.volser || cartridge.barcode} has suspicious lifetime metrics: ${rawValueTB.toFixed(2)} TB written to ${capacityTB.toFixed(2)} TB cartridge (${mediaType})`);
          }

          if (cartridgeUsedBytes > capacity.native) {
            //console.log(`[CapacityCalculator] Cartridge ${cartridge.volser || cartridge.barcode}: capping used bytes from ${cartridgeUsedBytes} to ${capacity.native}`);
            cartridgeUsedBytes = capacity.native;
          }
        } else if (cartridge[opts.cartridgeStatusField!] === opts.assignedStatusValue) {
          cartridgeUsedBytes = capacity.native * opts.defaultCapacityEstimate!;
          //console.log(`[CapacityCalculator] Cartridge ${cartridge.volser || cartridge.barcode}: no lifetime metrics, using estimate ${opts.defaultCapacityEstimate! * 100}% = ${cartridgeUsedBytes} bytes`);
        } else {
          //console.log(`[CapacityCalculator] Cartridge ${cartridge.volser || cartridge.barcode}: no lifetime metrics, status=${cartridge[opts.cartridgeStatusField!]}, not assigned - using 0 bytes`);
        }
      }

      usedCapacityBytes += cartridgeUsedBytes;
    }

    if (usedCapacityBytes > totalNativeCapacityBytes) {
      //console.log(`[CapacityCalculator] Capping total used capacity from ${usedCapacityBytes} to ${totalNativeCapacityBytes}`);
      usedCapacityBytes = totalNativeCapacityBytes;
    }

    const freeCapacityBytes = Math.max(0, totalNativeCapacityBytes - usedCapacityBytes);
    const capacityUtilizationBytes = totalNativeCapacityBytes > 0
      ? Math.min(100, (usedCapacityBytes / totalNativeCapacityBytes) * 100)
      : 0;
    const averageCompressionRatio = cartridgeCount > 0 ? totalCompressionRatio / cartridgeCount : 2.5;

    //console.log(`[CapacityCalculator] Final results:`);
    //console.log(`[CapacityCalculator] - Total Native Capacity: ${totalNativeCapacityBytes} bytes (${TapeUtils.roundTo(totalNativeCapacityBytes / (1024 ** 4), 1)} TB)`);
    //console.log(`[CapacityCalculator] - Total Compressed Capacity: ${totalCompressedCapacityBytes} bytes (${TapeUtils.roundTo(totalCompressedCapacityBytes / (1024 ** 4), 1)} TB)`);
    //console.log(`[CapacityCalculator] - Used Capacity: ${usedCapacityBytes} bytes (${TapeUtils.roundTo(usedCapacityBytes / (1024 ** 4), 1)} TB)`);
    //console.log(`[CapacityCalculator] - Free Capacity: ${freeCapacityBytes} bytes (${TapeUtils.roundTo(freeCapacityBytes / (1024 ** 4), 1)} TB)`);
    //console.log(`[CapacityCalculator] - Capacity Utilization: ${capacityUtilizationBytes}%`);
    //console.log(`[CapacityCalculator] - Average Compression Ratio: ${averageCompressionRatio}`);
    //console.log(`[CapacityCalculator] - Cartridge Count: ${cartridgeCount}`);

    return {
      totalNativeCapacityBytes,
      totalCompressedCapacityBytes,
      usedCapacityBytes,
      freeCapacityBytes,
      capacityUtilizationBytes,
      averageCompressionRatio,
      projectedFullDate: this.calculateProjectedFullDate(usedCapacityBytes, totalNativeCapacityBytes),
      totalNativeCapacityTB: TapeUtils.roundTo(totalNativeCapacityBytes / (1024 ** 4), 1),
      totalCompressedCapacityTB: TapeUtils.roundTo(totalCompressedCapacityBytes / (1024 ** 4), 1),
      usedCapacityTB: TapeUtils.roundTo(usedCapacityBytes / (1024 ** 4), 1),
      freeCapacityTB: TapeUtils.roundTo(freeCapacityBytes / (1024 ** 4), 1),
      cartridgeCount
    };
  }

  public static generateCapacitySummaryMessage(analysis: CapacityAnalysisResult): string {
    const utilization = analysis.capacityUtilizationBytes;
    if (utilization > 95) {
      return 'Critical: Library capacity is nearly full. Immediate expansion recommended.';
    } else if (utilization > 85) {
      return 'Warning: Library capacity is approaching full. Consider expansion planning.';
    } else if (utilization > 70) {
      return 'Good: Library has adequate capacity with room for growth.';
    } else {
      return 'Excellent: Library has plenty of available capacity.';
    }
  }

  private static calculateMonthlyGrowthBytes(usedBytes: number, totalBytes: number): number {
    if (totalBytes === 0) return 0;
    return totalBytes * 0.02;
  }

  private static calculateMonthsToFull(usedBytes: number, totalBytes: number, monthlyGrowthBytes: number): number {
    if (monthlyGrowthBytes <= 0) return 999;
    const remainingBytes = totalBytes - usedBytes;
    return Math.ceil(remainingBytes / monthlyGrowthBytes);
  }

  private static calculateProjectedFullDate(usedBytes: number, totalBytes: number): string {
    const monthsToFull = this.calculateMonthsToFull(
      usedBytes,
      totalBytes,
      this.calculateMonthlyGrowthBytes(usedBytes, totalBytes)
    );

    if (monthsToFull >= 999) return 'Never (at current usage)';

    const projectedDate = new Date();
    projectedDate.setMonth(projectedDate.getMonth() + monthsToFull);
    return projectedDate.toISOString().split('T')[0];
  }
}
