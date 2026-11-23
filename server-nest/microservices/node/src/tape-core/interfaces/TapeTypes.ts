/**
 * Common types for Tape Library monitoring
 */

import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { TapeArchitecture } from "tape-core/models/TapeModels";

/**
 * Supported tape library types
 */
export enum TapeLibraryType {
  TS2900 = 'ibmts2900',
  TS3500 = 'ibmts3500',
  TS4300 = 'ibmts4300',
  TS4500 = 'ibmts4500',
  QUANTUM_SCALAR = 'quantumscalar',
  CYBERNETICS_VTL = 'cyberneticsvtl'
}

/**
 * Base configuration for tape library connection
 */
export interface TapeLibraryConfig {
  microservice: string;
  hostcfg_id: string;  // Changed to string to match HostCfgDataDTO
  hostalias: string;
  host: string;
  apiPort: number;
  apiUsername: string;
  apiPassword: string;
  debug?: boolean;
  timeout?: number; // Add timeout property for HTTP requests

  // SNMP specific fields (for TS2900, TS3500 and other SNMP-based tape libraries)
  snmpHost?: string;
  snmpPort?: number;
  snmpCommunity?: string;
  snmpVersion?: string;
  snmpTimeout?: number;  // SNMP request timeout in ms (default: 20000 for slow devices)
  snmpRetries?: number;  // SNMP request retries (default: 2)
  snmpMaxRepetitions?: number;  // SNMP GETBULK max repetitions (default: 10, lower for slow devices)

  // SNMPv3 specific fields
  snmpSecUser?: string;
  snmpSecLevel?: string; // noAuthNoPriv | authNoPriv | authPriv
  snmpAuthProtocol?: string; // MD5 | SHA | SHA512
  snmpAuthPassword?: string;
  snmpPrivProtocol?: string; // DES | AES | AES128 | AES256
  snmpPrivPassword?: string;

  readonly libraryType: string;
}

/**
 * Create a TapeLibraryConfig object with a libraryType property
 * @param data - The data to create the TapeLibraryConfig object from
 * @returns A TapeLibraryConfig object with a libraryType property
 */
export const createTapeLibraryConfig = (data: Omit<TapeLibraryConfig, 'libraryType'>): TapeLibraryConfig => {
  return {
    ...data,
    get libraryType(): string {
      return data.microservice;  // Simply return microservice value
    }
  };
};

/**
 * Task information wrapper
 */
export interface TapeTaskInfo {
  jwt: string;
  task: string;
  data: TapeLibraryConfig;
  destinations?: MicroserviceTaskDataDTO["destinations"];
}

/**
 * Common library information
 */
export interface LibraryInfo {
  name?: string; // Add name property
  serialNumber: string;
  model: string;
  firmwareVersion: string;
  status: string;
  totalSlots: number;
  usedSlots?: number;
  totalCartridges?: number;
  totalDrives?: number;
  assignedDrives?: number;
  totalCapacity?: number;
  licensedCapacity?: number;
  assignedCartridges?: number;
  secureCommunications?: string;
  lastUpdateTime?: string;

  // IBM TS2900 specific properties (optional for compatibility)
  controllerComponents?: any;   // Controller component statuses (power, magazine, IE, robot, etc.)

  // Quantum Scalar specific properties (optional for compatibility)
  productId?: string;           // Product ID for Quantum Scalar
  vendorId?: string;            // Vendor ID
  mode?: string;                // Library mode
  state?: string;               // Library state (alternative to status)
  libraryUpTime?: string;       // Library uptime
  roboticsGeneration?: string;  // Robotics generation
  libraryController?: string;   // Library controller
  roboticController?: string;   // Robotic controller
  moduleCount?: string;         // Number of modules
  towerCount?: string;          // Number of towers
  driveCount?: string;          // Number of drives
  assignedDriveCount?: string;  // Number of assigned drives
  storageSlotCount?: string;    // Number of storage slots
  assignedStorageSlotCount?: string; // Number of assigned storage slots
  ieSlotCount?: string;         // Number of IE slots
  assignedIeSlotCount?: string; // Number of assigned IE slots
  cleaningSlotCount?: string;   // Number of cleaning slots
  mediaInStorageCount?: string; // Number of media in storage
  mediaInDriveCount?: string;   // Number of media in drives
  mediaInIeCount?: string;      // Number of media in IE
  cleaningMediaCount?: string;  // Number of cleaning media
  systemMediaCount?: string;    // Number of system media
  parkingModules?: string;      // Parking modules flag
  ieAreaCount?: string;         // Number of IE areas
}

/**
 * Coordinate information for Quantum Scalar libraries
 */
export interface TapeCoordinate {
  frame?: number; // I3/i6/i6H: Always 1, I6000: 0 through number of frames/modules
  rack?: number; // I3/i6/i6H: Always 1, I6000: 1(back side), 2(door side)
  section?: number; // I3/i6/i6H: vertical location within library module stack, I6000: row of magazines(1-10) or drives(1-2)
  column?: number; // I3/i6/i6H: magazine/bay column location, I6000: column of magazines(1-10) or drives(1-12)
  row?: number; // I3/i6/i6H: magazine slot or drive location within column, I6000: magazine slots or drive location
  type?: number; // 0(N/A), 1(Robot), 2(Storage), 3(IE), 4(Drive), 5(XIE), 6(Cleaning)
}

/**
 * Drive information
 */
export interface DriveInfo {
  id: string;
  serialNumber: string;
  model: string;
  status: string | number;
  type: string | {
    domainType: number;
    vendor: string;
    productId: string;
    sledType: number;
    interface: number;
    formFactor: string;
  };
  firmwareVersion?: string;
  elementAddress?: number;
  logicalLibrary?: string;
  location?: string;
  interface?: string;
  operation?: string;
  volser?: string | null;
  mtm?: string;
  mounts?: number;
  accessible?: string;
  barcode?: string;
  beacon?: string;
  encryption?: string;
  interfaceMode?: string;
  lastCleaned?: string | null;
  mediaType?: string;
  state?: string;
  use?: string;
  wwnn?: string;
  mfgSerialNumber?: string;
  module?: string;
  row?: string;
  position?: string;
  generation?: number;
  logicalNumber?: number;
  physicalNumber?: number;
  product?: string;
  vendor?: string;
  powerStatus?: boolean;
  presenceStatus?: boolean;
  errorState?: boolean;
  cartridgeLoaded?: boolean;
  // Quantum Scalar specific properties (optional for compatibility)
  physicalSerialNumber?: string;
  logicalSerialNumber?: string;
  coordinate?: TapeCoordinate;
  mode?: number;
  address?: string; // WWPN
  sledSerialNumber?: string;
  sledBootFirmwareVersion?: string;
  sledAppFirmwareVersion?: string;
  portCount?: number;
  fipsCapable?: boolean;
  driveNumber?: number; // Consecutive, top-down drive index within library
  mediaBarcode?: string;
  mediaHomeCoordinate?: TapeCoordinate; // The slot's SCSI source/home coordinate
  cleaningStatus?: number; // Bitmap: 0(not needed), 1(recommended periodic), 2(required now), 4(error-code based), 8(log page 3E based)
  settings?: {
    controlPath?: {
      primary?: boolean;
      type?: number; // 1(None), 2(Standard/CP), 3(Basic/CPF), 4(Advanced/ACPF), 5(Multi Control Path), 6(Advanced Control Path IBM)
      subType?: number; // 1(None), 2(Active), 3(Standby)
    };
    dataPath?: number; // 1(Standard), 2(Basic), 3(Advanced), 4(MultiPath)
    encryption?: {
      method?: number; // 0(None), 1(AME), 2(LME), 4(SME)
      fips?: boolean;
    };
    ipAddress?: string;
    bladeCoordinate?: TapeCoordinate; // See Figure 29: coordinate
    bladeAttachedType?: number; // 0(None), 1(FC IO Blade), 2(EEB), 4(NAS/LTFS Blade), 5(Windows Blade), 6(EMB)
    license?: number; // 7(EKM), 11(SNW), 15(Path Failover), 16(Advance Path Failover), 17(SKM)
  };
  partition?: string;
  owner?: string; // Owning partition or NULL
}

/**
 * Media/Cartridge information
 */
export interface MediaInfo {
  volser: string;
  barcode: string;
  type: string;
  status: string;
  location: string;
  elementAddress?: number;
  generation?: string;
  format?: string;
  usageCount?: number;
  typeDescription?: string;
  internalAddress?: string;
  nativeCapacity?: number;
  mostRecentUsage?: string;
  lastAccess?: string;
  remainingCleans?: number;  // For cleaning cartridges
  logicalLibrary?: string;   // Logical library assignment
  density?: string;          // Media density
  encrypted?: string;        // Encryption status as string
  worm?: string | boolean;   // WORM (write once read many)
  vendor?: string;           // Vendor name
  manufactureDate?: string;  // Manufacturing date
  lifetimeRemaining?: number; // Remaining lifetime percentage
  mediaType?: string | number;        // Media type (LTO, etc.) - allow number for Quantum Scalar
  lifetimeMetrics?: any;     // Lifetime metrics for performance calculations

  // Additional properties for TS4300/TS4500
  capacity?: number;
  encryptionSupported?: boolean;
  access?: boolean;
  blocked?: boolean;
  mailslot?: boolean;
  subType?: string;

  // Quantum Scalar specific properties (optional for compatibility)
  cartridgeType?: number; // 0=data, 1=cleaning, 2=fup, 3=diagnostic
  accessible?: boolean;
  currentOwner?: string;
  previousOwner?: string;
  encryption?: string; // "Unknown", "Encrypted", "Not Encrypted"
  shared?: boolean | string;
  ieStatus?: number;
  isWorm?: boolean;
  accessStatus?: string | number;         // Access status for Quantum Scalar (allow number)
  coordinate?: TapeCoordinate;              // Media coordinate information
}

/**
 * Event/Alert information
 */
export interface EventInfo {
  id: string;
  timestamp: string;
  severity: string;
  message: string;
  component?: string;
  resolved?: boolean;
  errorCode?: string;        // Error code from system
  user?: string;             // User who triggered event
  location?: string;         // Physical location
  state?: string;            // State information
}

/**
 * Collected data structure
 */
export interface TapeLibraryData {
  library: LibraryInfo;
  drives: DriveInfo[];
  media: MediaInfo[];
  events: EventInfo[];
  // Quantum Scalar specific components
  ethernetBlades?: any[];
  robots?: any[];
  blades?: any[];
  towers?: any[];
  cleaningCartridges?: any[];
  collectionTimestamp: string;
  timestamp?: number; // Add timestamp property for compatibility
}

/**
 * Architecture item format for system integration
 */
export interface TapeArchitectureItem {
  hostcfg_id: string;
  hw_type: string;
  item_id: string;
  label: string;
  parents: string[];
  subsystem: string;
  wwn?: string;
}

/**
 * ENHANCED ANALYZER ARCHITECTURE - Shared across all tape library types
 */

/**
 * Normalized status levels used by all tape library types
 */
export type NormalizedStatus = 'ok' | 'warning' | 'error' | 'critical' | 'unknown';

/**
 * Severity levels for UI display
 */
export type SeverityLevel = 'ok' | 'warning' | 'error' | 'critical' | 'info' | 'unknown';

/**
 * Base analyzer interface that all tape library analyzers must implement
 */
export interface BaseTapeAnalyzer {
  /**
   * Perform analysis and return results
   */
  analyze(): TapeAnalysisResult;

  /**
   * Validate input data before analysis
   */
  validateInput(): boolean;

  /**
   * Get analyzer name for logging
   */
  getAnalyzerName(): string;
}

/**
 * Analysis result structure for all analyzers
 */
export interface TapeAnalysisResult {
  readonly success: boolean;
  readonly data: any;
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
  readonly timestamp: string;
}

/**
 * Status mapping result for all tape libraries
 */
export interface TapeStatusMappingResult {
  readonly originalStatus: string;
  readonly normalizedStatus: NormalizedStatus;
  readonly severity: SeverityLevel;
  readonly description: string;
  readonly requiresAttention: boolean;
}

/**
 * Customer question analyzers - standardized across all tape libraries
 */

/**
 * Operational status analyzer - "Can I backup now?"
 */
export interface TapeOperationalAnalyzer extends BaseTapeAnalyzer {
  /**
   * Check if library can perform backup operations
   */
  canBackupNow(): boolean;

  /**
   * Get backup readiness status with details
   */
  getBackupReadiness(): TapeBackupReadinessResult;

  /**
   * Get operational blockers that prevent normal operation
   */
  getOperationalBlockers(): readonly string[];
}

/**
 * Security analyzer - "Is my data protected?"
 */
export interface TapeSecurityAnalyzer extends BaseTapeAnalyzer {
  /**
   * Calculate encryption compliance percentage
   */
  getCompliancePercentage(): number;

  /**
   * Check if system meets compliance requirements
   */
  isCompliant(): boolean;

  /**
   * Get security risks identified
   */
  getSecurityRisks(): readonly TapeSecurityRisk[];
}

/**
 * Capacity analyzer - "Do I need more storage?"
 */
export interface TapeCapacityAnalyzer extends BaseTapeAnalyzer {
  /**
   * Get overall library capacity information
   */
  getLibraryCapacity(): TapeLibraryCapacityResult;

  /**
   * Determine if expansion is needed
   */
  needsExpansion(): boolean;

  /**
   * Get capacity forecast
   */
  getCapacityForecast(): TapeCapacityForecast;
}

/**
 * Drive performance analyzer - "Are my drives performing well?"
 */
export interface TapeDriveAnalyzer extends BaseTapeAnalyzer {
  /**
   * Get drive performance metrics
   */
  getPerformanceMetrics(): TapeDrivePerformanceResult;

  /**
   * Get drive health analysis
   */
  getDriveHealthAnalysis(): TapeDriveHealthResult;

  /**
   * Identify underperforming drives
   */
  getUnderperformingDrives(): readonly TapeUnderperformingDrive[];
}

/**
 * Common result types for analyzers
 */
export interface TapeBackupReadinessResult {
  readonly status: 'ready' | 'limited' | 'not_ready' | 'unknown';
  readonly level: 'ok' | 'warning' | 'critical' | 'unknown';
  readonly message: string;
  readonly blockers: readonly string[];
}

export interface TapeSecurityRisk {
  readonly level: 'low' | 'medium' | 'high' | 'critical';
  readonly description: string;
  readonly recommendation: string;
}

export interface TapeLibraryCapacityResult {
  readonly totalCapacity: number;
  readonly currentCartridges: number;
  readonly freeSlots: number;
  readonly utilizationPercentage: number;
  readonly capacityLevel: 'normal' | 'high' | 'critical';
}

export interface TapeCapacityForecast {
  readonly currentGrowthRate: number;
  readonly estimatedFullDate?: string;
  readonly recommendExpansion: boolean;
  readonly forecastAccuracy: 'high' | 'medium' | 'low';
}

export interface TapeDrivePerformanceResult {
  readonly averageThroughput: number;
  readonly peakThroughput: number;
  readonly averageUtilization: number;
  readonly performanceLevel: 'excellent' | 'good' | 'average' | 'poor';
}

export interface TapeDriveHealthResult {
  readonly totalDrives: number;
  readonly healthyDrives: number;
  readonly degradedDrives: number;
  readonly failedDrives: number;
  readonly overallHealth: 'excellent' | 'good' | 'fair' | 'poor';
}

export interface TapeUnderperformingDrive {
  readonly location: string;
  readonly model: string;
  readonly issue: string;
  readonly recommendation: string;
}

/**
 * Enhanced customer summary for dashboard
 */
export interface TapeCustomerSummary {
  // Quick answers to key customer questions
  readonly canBackupNow: boolean;
  readonly isSecure: boolean;
  readonly needsExpansion: boolean;
  readonly performanceGood: boolean;

  // Key metrics for dashboard
  readonly healthScore: number; // 0-100
  readonly securityLevel: number; // 0-100
  readonly capacityLevel: number; // 0-100
  readonly performanceLevel: number; // 0-100

  // Critical issues requiring attention
  readonly criticalIssues: readonly string[];
  readonly recommendations: readonly string[];
}

/**
 * ENHANCED CONFIGURATION ARCHITECTURE
 */

/**
 * Configuration component types supported by tape libraries
 */
export type TapeComponentType =
  | 'library'
  | 'frames'
  | 'drives'
  | 'logicallibrary'
  | 'logicallibraries'
  | 'robotic_accessors'
  | 'cleaning_cartridges'
  | 'diagnostic_cartridges'
  | 'data_cartridges'
  | 'data_cartridges_unassigned'
  | 'unassigned_cartridges'
  | 'events'
  | 'ports'
  | 'ethernetports'
  | 'powersupplies'
  | 'fcports'
  | 'sasports'
  | 'scsiports'
  | 'iostations'
  | 'slots'
  | 'blades'
  | 'towers'
  | 'magazines'
  | 'partitions'
  | 'ie_stations'
  | 'ras_tickets';

/**
 * Base configuration item interface
 */
export interface TapeConfigurationItem {
  readonly id: string;
  readonly type: TapeComponentType;
  readonly timestamp: string;
  readonly configuration: Record<string, any>;
}

/**
 * Configuration manager interface
 */
export interface TapeConfigurationManager {
  /**
   * Generate configuration for all components
   */
  generateConfiguration(data: TapeLibraryData): Record<string, any>;

  /**
   * Generate configuration for specific component type
   */
  generateComponentConfiguration(
    type: TapeComponentType,
    data: TapeLibraryData,
    timestamp: number
  ): Record<string, any>;

  /**
   * Get supported component types
   */
  getSupportedComponents(): readonly TapeComponentType[];
}

/**
 * Component handler interface for processing specific component types
 */
export interface TapeComponentHandler<T = any> {
  /**
   * Component type this handler processes
   */
  readonly componentType: TapeComponentType;

  /**
   * Process component data and generate configuration
   */
  processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, T>;

  /**
   * Generate performance metrics for component
   */
  generatePerformance?(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any>;

  /**
   * Validate component data
   */
  validateData(data: TapeLibraryData): boolean;

  /**
   * Get component-specific architecture items
   */
  getArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[];
}

/**
 * Architecture builder interface
 */
export interface TapeArchitectureBuilder {
  /**
   * Build complete architecture from tape library data
   */
  buildArchitecture(data: TapeLibraryData): TapeArchitecture;

  /**
   * Add component to architecture
   */
  addComponent(
    componentType: TapeComponentType,
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[];

  /**
   * Get frame-dependent components
   */
  getFrameDependentComponents(): readonly TapeComponentType[];
}

/**
 * Component configuration data without status information
 */
export interface TapeComponentConfiguration {
  // Network configuration
  networkConfig?: {
    ipv4Address?: string;
    ipv4Gateway?: string;
    ipv4Subnet?: string;
    macAddress?: string;
    ipv6Address?: string;
  };

  // Physical configuration
  physicalConfig?: {
    location: string;
    serialNumber?: string;
    model?: string;
    firmware?: string;
    mtm?: string;
  };

  // Capacity configuration
  capacityConfig?: {
    totalSlots?: number;
    usedSlots?: number;
    totalCapacity?: number;
    usedCapacity?: number;
  };

  // Performance configuration
  performanceConfig?: {
    throughput?: number;
    utilizationTarget?: number;
    compressionRatio?: number;
  };

  // Security configuration
  securityConfig?: {
    encryptionEnabled?: boolean;
    secureCommunications?: boolean;
    accessControl?: string;
  };

  // Operational configuration
  operationalConfig?: {
    state?: string;
    status?: string;
    mode?: string | number;
    online?: boolean;
    operational?: boolean;
  };
}

/**
 * Extended Component Configuration for newer handlers
 * Provides additional fields while maintaining backwards compatibility
 */
export interface ExtendedTapeComponentConfiguration extends TapeComponentConfiguration {
  // Additional future configurations can go here
  // This allows gradual migration without breaking existing handlers
}

/**
 * Performance manager interface
 */
export interface TapePerformanceManager {
  /**
   * Generate performance metrics for all components
   */
  generatePerformance(data: TapeLibraryData): Record<string, any>;

  /**
   * Generate performance metrics for specific component type
   */
  generateComponentPerformance(
    type: TapeComponentType,
    data: TapeLibraryData,
    timestamp: string
  ): Record<string, any>;

  /**
   * Get supported performance components
   */
  getSupportedPerformanceComponents(): readonly TapeComponentType[];
}