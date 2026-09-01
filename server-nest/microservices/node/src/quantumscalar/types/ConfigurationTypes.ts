/**
 * Quantum Scalar Configuration Types
 */

/**
 * Quantum Scalar specific configuration
 */
export interface QuantumScalarConfig {
  // API Configuration
  apiHost: string;
  apiPort: number;
  apiUsername: string;
  apiPassword: string;
  apiTimeout: number;
  apiRetries: number;

  // Library Configuration
  libraryName: string;
  libraryModel: string;
  librarySerialNumber: string;

  // Monitoring Configuration
  monitoringInterval: number; // seconds
  healthCheckInterval: number; // seconds
  dataCollectionInterval: number; // seconds

  // Performance Configuration
  enablePerformanceMonitoring: boolean;
  enableCapacityMonitoring: boolean;
  enableHealthMonitoring: boolean;

  // Security Configuration
  enableEncryption: boolean;
  enableSecureCommunications: boolean;
  enableAccessControl: boolean;

  // Reporting Configuration
  enableDetailedReporting: boolean;
  enableHistoricalData: boolean;
  dataRetentionDays: number;

  // Advanced Configuration
  enableEDLM: boolean;
  enableAMP: boolean;
  enableActiveVault: boolean;
  enableLTFS: boolean;
}

/**
 * Quantum Scalar component configuration
 */
export interface QuantumScalarComponentConfig {
  // Drive Configuration
  driveConfig: {
    enableFirmwareLeveling: boolean;
    enableCleaning: boolean;
    enableSpoofing: boolean;
    enableEncryption: boolean;
    controlPathType: string;
    dataPathType: string;
  };

  // Media Configuration
  mediaConfig: {
    enableMediaTypeChecking: boolean;
    enableBarcodeReporting: boolean;
    enableAutoImport: boolean;
    enableAutoExport: boolean;
    enableWORM: boolean;
  };

  // Partition Configuration
  partitionConfig: {
    enableEDLM: boolean;
    enableAMP: boolean;
    enableActiveVault: boolean;
    enableLTFS: boolean;
    enableSharedIE: boolean;
  };

  // Network Configuration
  networkConfig: {
    enableSNMP: boolean;
    enableNTP: boolean;
    primaryNTPAddress: string;
    secondaryNTPAddress: string;
    timezone: string;
  };
}

/**
 * Quantum Scalar status configuration
 */
export interface QuantumScalarStatusConfig {
  // Status thresholds
  thresholds: {
    capacityWarning: number; // percentage
    capacityCritical: number; // percentage
    driveUtilizationWarning: number; // percentage
    driveUtilizationCritical: number; // percentage
    cleaningRequired: number; // days
    firmwareUpdateRequired: number; // days
  };

  // Status mappings
  statusMappings: {
    library: Record<string, string>;
    drive: Record<string, string>;
    media: Record<string, string>;
    partition: Record<string, string>;
    robot: Record<string, string>;
    tower: Record<string, string>;
  };

  // Health indicators
  healthIndicators: {
    library: string[];
    drive: string[];
    media: string[];
    partition: string[];
    robot: string[];
    tower: string[];
  };
}

/**
 * Quantum Scalar performance configuration
 */
export interface QuantumScalarPerformanceConfig {
  // Performance metrics
  metrics: {
    enableThroughputMonitoring: boolean;
    enableUtilizationMonitoring: boolean;
    enableErrorMonitoring: boolean;
    enableCleaningMonitoring: boolean;
  };

  // Performance thresholds
  thresholds: {
    throughputWarning: number; // MB/s
    throughputCritical: number; // MB/s
    utilizationWarning: number; // percentage
    utilizationCritical: number; // percentage
    errorRateWarning: number; // percentage
    errorRateCritical: number; // percentage
  };

  // Performance reporting
  reporting: {
    enableHourlyReports: boolean;
    enableDailyReports: boolean;
    enableWeeklyReports: boolean;
    enableMonthlyReports: boolean;
  };
}

/**
 * Quantum Scalar capacity configuration
 */
export interface QuantumScalarCapacityConfig {
  // Capacity monitoring
  monitoring: {
    enableSlotMonitoring: boolean;
    enableMediaMonitoring: boolean;
    enablePartitionMonitoring: boolean;
    enableGrowthProjection: boolean;
  };

  // Capacity thresholds
  thresholds: {
    slotUtilizationWarning: number; // percentage
    slotUtilizationCritical: number; // percentage
    mediaUtilizationWarning: number; // percentage
    mediaUtilizationCritical: number; // percentage
    partitionUtilizationWarning: number; // percentage
    partitionUtilizationCritical: number; // percentage
  };

  // Capacity planning
  planning: {
    enableCapacityForecasting: boolean;
    forecastPeriod: number; // months
    growthRateEstimation: boolean;
    expansionRecommendations: boolean;
  };
}