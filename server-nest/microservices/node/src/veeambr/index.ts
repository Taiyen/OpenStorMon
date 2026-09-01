/**
 * VeeamBR Microservice Exports
 */

// Types
export * from './Types';

// Endpoints
export { VeeamBREndpoints } from './VeeamBREndpoints';

// Collector
export { VeeamBRCollector } from './VeeamBRCollector';

// Tasks
export { FetchTask } from './FetchTask';
export { TestTask } from './TestTask';

// Managers
export { VeeamBRArchitectureManager } from './managers/VeeamBRArchitectureManager';
export { VeeamBRConfigurationManager } from './managers/VeeamBRConfigurationManager';
export { VeeamBRPerformanceManager } from './managers/VeeamBRPerformanceManager';
export { VeeamBRHealthManager } from './managers/VeeamBRHealthManager';

// Handlers
export { JobHandler } from './handlers/JobHandler';
export { RepositoryHandler } from './handlers/RepositoryHandler';
export { ProxyHandler } from './handlers/ProxyHandler';
export { ServerHandler } from './handlers/ServerHandler';
export { BackupHandler } from './handlers/BackupHandler';

// Helpers
export { ConnectionTester } from './helpers/ConnectionTester';
export { ByteParser } from './helpers/ByteParser';

// StatusMapper
export {
  // Type definitions
  HealthStatus,

  // Status constants (as objects, different from Types.ts type definitions)
  JobStatus as JobStatusValues,
  SessionResult,
  ServerStatus,

  // Threshold constants
  CAPACITY_THRESHOLD,
  PROXY_UTILIZATION_THRESHOLD,

  // Status code mapping
  JOB_STATUS_CODE_MAP,
  getJobStatusCode,

  // Status to health mapping
  mapJobOperationalStatusToHealth,
  mapSessionResultToHealth,
  mapServerStatusToHealth,
  mapCapacityToHealth,
  mapRepositoryOnlineToHealth,

  // Status check utilities
  isJobActive as isJobActiveStatus,
  isServerOnline,
  isSessionSuccessful,

  // Capacity utilities
  calculateUsedPercent as calculateUsedPercentUtil,

  // Overall health calculation
  calculateOverallHealth,
  aggregateDeviceHealth,

  // Message formatting
  buildJobHealthMessage,
  buildRepositoryCapacityMessage,
  buildRepositoryHealthMessage,
  buildProxyHealthMessage,

  // Utility functions
  normalizeStatus
} from './helpers/StatusMapper';

// Entities - explicit exports to avoid conflicts
export {
  getJobSubsystemFromType,
  getJobTypeLabel,
  isJobActive,
  getJobHealthStatus,
  getJobOperationalStatus
} from './handlers/entities/JobEntity';

export {
  getRepositoryHealthStatus,
  calculateUsedPercent,
  getRepositoryTypeLabel
} from './handlers/entities/RepositoryEntity';

export {
  getProxyHealthStatus,
  getProxyTypeLabel
} from './handlers/entities/ProxyEntity';

export {
  getServerTypeLabel,
  getServerHealthStatus
} from './handlers/entities/ServerEntity';

export {
  buildBackupItemId,
  buildBackupObjectItemId,
  getBackupHealthStatus
} from './handlers/entities/BackupEntity';

// Entity interfaces
export type { JobEntity } from './handlers/entities/JobEntity';
export type { RepositoryEntity, ScaleOutRepositoryEntity } from './handlers/entities/RepositoryEntity';
export type { ProxyEntity } from './handlers/entities/ProxyEntity';
export type { ServerEntity } from './handlers/entities/ServerEntity';
export type { BackupEntity, BackupObjectEntity } from './handlers/entities/BackupEntity';
