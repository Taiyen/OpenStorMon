/**
 * Quantum Scalar Component Interfaces
 */

import { TapeComponentHandler, TapeLibraryData, TapeArchitectureItem } from '../../tape-core';

/**
 * Base interface for Quantum Scalar component handlers
 */
export interface QuantumScalarComponentHandler<T = any> extends TapeComponentHandler<T> {
  /**
   * Set additional data for the handler
   */
  setAdditionalData?(additionalData: any): void;

  /**
   * Set lifetime metrics for the handler
   */
  setLifetimeMetrics?(lifetimeMetrics: any): void;

  /**
   * Get Quantum Scalar specific configuration
   */
  getQuantumScalarConfig?(): any;
}

/**
 * Quantum Scalar Device Handler Interface
 */
export interface QuantumScalarDeviceHandler extends QuantumScalarComponentHandler {
  /**
   * Process device/library configuration
   */
  processDeviceConfiguration(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any>;

  /**
   * Get device architecture items
   */
  getDeviceArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[];

  /**
   * Generate device performance metrics
   */
  generateDevicePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any>;
}

/**
 * Quantum Scalar Drive Handler Interface
 */
export interface QuantumScalarDriveHandler extends QuantumScalarComponentHandler {
  /**
   * Process drive configuration
   */
  processDriveConfiguration(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any>;

  /**
   * Get drive architecture items
   */
  getDriveArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[];

  /**
   * Generate drive performance metrics
   */
  generateDrivePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any>;

  /**
   * Process drive cleaning data
   */
  processDriveCleaning?(cleaningData: any[], hostcfgId: string, timestamp: string): Record<string, any>;

  /**
   * Process drive utilization data
   */
  processDriveUtilization?(utilizationData: any[], hostcfgId: string, timestamp: string): Record<string, any>;
}

/**
 * Quantum Scalar Media Handler Interface
 */
export interface QuantumScalarMediaHandler extends QuantumScalarComponentHandler {
  /**
   * Process media configuration
   */
  processMediaConfiguration(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any>;

  /**
   * Get media architecture items
   */
  getMediaArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[];

  /**
   * Generate media performance metrics
   */
  generateMediaPerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any>;

  /**
   * Process media usage data
   */
  processMediaUsage?(usageData: any[], hostcfgId: string, timestamp: string): Record<string, any>;

  /**
   * Group media by type
   */
  groupMediaByType?(media: any[]): Record<string, any[]>;

  /**
   * Count media by status
   */
  countMediaByStatus?(media: any[]): Record<string, number>;
}

/**
 * Quantum Scalar Logical Library Handler Interface
 */
export interface QuantumScalarLogicalLibraryHandler extends QuantumScalarComponentHandler {
  /**
   * Process logical library configuration
   */
  processLogicalLibraryConfiguration(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any>;

  /**
   * Get logical library architecture items
   */
  getLogicalLibraryArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[];

  /**
   * Generate logical library performance metrics
   */
  generateLogicalLibraryPerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any>;

  /**
   * Process partition utilization data
   */
  processPartitionUtilization?(utilizationData: any[], hostcfgId: string, timestamp: string): Record<string, any>;
}

/**
 * Quantum Scalar Accessor Handler Interface
 */
export interface QuantumScalarAccessorHandler extends QuantumScalarComponentHandler {
  /**
   * Process accessor configuration
   */
  processAccessorConfiguration(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any>;

  /**
   * Get accessor architecture items
   */
  getAccessorArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[];

  /**
   * Generate accessor performance metrics
   */
  generateAccessorPerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any>;
}

/**
 * Quantum Scalar Event Handler Interface
 */
export interface QuantumScalarEventHandler extends QuantumScalarComponentHandler {
  /**
   * Process event configuration
   */
  processEventConfiguration(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any>;

  /**
   * Get event architecture items
   */
  getEventArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[];

  /**
   * Generate event performance metrics
   */
  generateEventPerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any>;

  /**
   * Process recent events
   */
  processRecentEvents?(events: any[], hostcfgId: string, timestamp: string): Record<string, any>;

  /**
   * Filter events by severity
   */
  filterEventsBySeverity?(events: any[], severity: string): any[];
}

/**
 * Quantum Scalar Blade Handler Interface
 */
export interface QuantumScalarBladeHandler extends QuantumScalarComponentHandler {
  /**
   * Process blade configuration
   */
  processBladeConfiguration(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any>;

  /**
   * Get blade architecture items
   */
  getBladeArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[];

  /**
   * Generate blade performance metrics
   */
  generateBladePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any>;
}

/**
 * Quantum Scalar Tower Handler Interface
 */
export interface QuantumScalarTowerHandler extends QuantumScalarComponentHandler {
  /**
   * Process tower configuration
   */
  processTowerConfiguration(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any>;

  /**
   * Get tower architecture items
   */
  getTowerArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[];

  /**
   * Generate tower performance metrics
   */
  generateTowerPerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any>;
}

/**
 * Quantum Scalar Element Handler Interface
 */
export interface QuantumScalarElementHandler extends QuantumScalarComponentHandler {
  /**
   * Process element configuration
   */
  processElementConfiguration(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any>;

  /**
   * Get element architecture items
   */
  getElementArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[];

  /**
   * Generate element performance metrics
   */
  generateElementPerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any>;

  /**
   * Filter elements by type
   */
  filterElementsByType?(elements: any[], type: string): any[];
}

/**
 * Quantum Scalar Segment Handler Interface
 */
export interface QuantumScalarSegmentHandler extends QuantumScalarComponentHandler {
  /**
   * Process segment configuration
   */
  processSegmentConfiguration(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any>;

  /**
   * Get segment architecture items
   */
  getSegmentArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[];

  /**
   * Generate segment performance metrics
   */
  generateSegmentPerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any>;
}