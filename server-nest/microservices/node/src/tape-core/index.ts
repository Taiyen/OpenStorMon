/**
 * Tape Core Module - Main entry point for tape library monitoring
 */

// Export interfaces and types
export * from './interfaces/TapeTypes';

// Export models
export * from './models/TapeModels';

// Export utilities
export { TapeUtils } from './utils/TapeUtils';
export { EthernetPortUtils } from './utils/EthernetPortUtils';
export { LocationUtils } from './utils/LocationUtils';
export { CapacityCalculator } from './utils/CapacityCalculator';
export type { EthernetPortData, EthernetPortConfiguration } from './utils/EthernetPortUtils';
export type { LocationInfo } from './utils/LocationUtils';
export type { CapacityCalculationOptions, CapacityAnalysisResult } from './utils/CapacityCalculator';

// Export base collector
export { BaseCollector } from './base/BaseCollector';

// Export configuration management
export { BaseConfigurationManager } from './base/ConfigurationManager';
export { BasePerformanceManager } from './base/PerformanceManager';
export { BaseComponentHandler } from './base/ComponentHandler';
export { BaseArchitectureBuilder, BaseTapeArchitectureBuilder } from './base/BaseArchitectureBuilder';
export { BaseStatusMapper } from './base/BaseStatusMapper';
export { BaseManager } from './base/BaseManager';
export type { StatusMappingConfig } from './base/BaseStatusMapper';

// Export specific collector interfaces
export type {
  TapeLibraryConfig,
  TapeLibraryData,
  LibraryInfo,
  DriveInfo,
  MediaInfo,
  EventInfo,
  TapeTaskInfo,
  TapeLibraryType,
  TapeArchitectureItem,
  TapeComponentType,
  TapeConfigurationManager,
  TapePerformanceManager,
  TapeComponentHandler,
  TapeArchitectureBuilder,
  TapeComponentConfiguration
} from './interfaces/TapeTypes';

// Export enhanced analyzer interfaces
export type {
  BaseTapeAnalyzer,
  TapeAnalysisResult,
  TapeStatusMappingResult,
  NormalizedStatus,
  SeverityLevel,
  TapeOperationalAnalyzer,
  TapeSecurityAnalyzer,
  TapeCapacityAnalyzer,
  TapeDriveAnalyzer,
  TapeBackupReadinessResult,
  TapeSecurityRisk,
  TapeLibraryCapacityResult,
  TapeCapacityForecast,
  TapeDrivePerformanceResult,
  TapeDriveHealthResult,
  TapeUnderperformingDrive,
  TapeCustomerSummary
} from './interfaces/TapeTypes';

// Export analysis models
export type {
  TapeArchitecture,
  TapeConfiguration,
  TapePerformance,
  TapeHealthStatus,
  MediaAnalysisReport,
  SlotEfficiencyReport,
  DrivePerformanceReport,
  EventAnalysisReport
} from './models/TapeModels';