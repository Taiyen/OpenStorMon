/**
 * TS4300 API Types
 *
 * TypeScript type definitions for IBM TS4300 Tape Library API
 * Based on ts4300-api-schema.json
 */

/**
 * Login request and response types
 */
export interface TS4300LoginRequest {
  username: string;
  password: string;
}

export interface TS4300LoginResponse {
  status: string;
  token?: string;
}

/**
 * API Version response
 */
export interface TS4300ApiVersion {
  version: string;
}

/**
 * Library information from /v1/library
 */
export interface TS4300Library {
  assignedCartridges?: number;
  firmware?: string;
  licensedCapacity?: number;
  name?: string | null;
  secureCommunications?: string;
  sn?: string;
  status?: string;
  time?: string;
  totalCapacity?: number;
  totalCartridges?: number;
}

/**
 * Dell ML3 BaseInfo structure (from /rest/library/baseinfo)
 * Richer structure than TS4300's /v1/library
 * Note: Dell API has typo "MacAdress" instead of "MacAddress" - we support both for compatibility
 */
export interface DellML3BaseInfo {
  BaseInfo?: {
    SerialNumber?: string;
    WWNodeName?: string; // Single WWN field in real data
    // MAC addresses - support both correct and typo versions
    MacAdress_1?: string; // Dell API typo: "Adress" (current Dell ML3 firmware)
    MacAdress_2?: string;
    MacAddress_1?: string; // Correct spelling (in case Dell fixes the typo)
    MacAddress_2?: string;
    Vendor?: string;
    ProductID?: string; // Dell uses "ProductID" not "Model"
    BaseFWRevision?: string; // Dell uses "BaseFWRevision" not "LibraryFWRevision"
    BaseFWBuildDate?: string;
    ExpansionFWRevision?: string;
    RoboticFWRevision?: string;
    RoboticHWRevision?: string;
    RoboticSerialNumber?: string;
    NoOfModules?: string; // String number
    LibraryType?: string; // String number
  };
  ModulesInfo?: Array<{
    PhysicalNumber?: string; // String number
    LogicalNumber?: string; // String number
    ReadyStatus?: string; // "TRUE"/"FALSE"
    SerialNumber?: string;
  }>;
}

/**
 * Dell ML3 Library Status (from /rest/library/status)
 * Contains accessor and general status info
 */
export interface DellML3LibraryStatus {
  BaseStatus?: {
    Information?: string; // e.g. "Idle (Online)"
    RobStatus?: string; // e.g. "Idle", "Moving", "Error", etc.
    MoveCount?: string; // String number, e.g. "12456"
    PowerUpCount?: string; // String number, e.g. "42"
    PowerOnTime?: string; // e.g. "45 days, 12 hours, 30 minutes"
    LibHealth?: string; // e.g. "OK", "Warning", "Error"
  };
}

/**
 * Drive information from /v1/drive
 */
export interface TS4300DriveBasic {
  barcode?: string;
  elementAddress?: number;
  encryption?: string;
  firmware?: string;
  interface?: string;
  location?: string;
  logicalLibrary?: string;
  mediaType?: string;
  mfgSn?: string;
  mounts?: number;
  mtm?: string;
  sn?: string;
  state?: 'loaded' | 'unloaded';
  use?: 'controlPath' | 'access';
  wwnn?: string;
}

/**
 * Detailed drive information from /v1/drive/information
 * Dell ML3 returns string booleans ("TRUE"/"FALSE"), TS4300 returns actual booleans
 */
export interface TS4300DriveInfo {
  ADTMode?: string;
  Barcode?: string | null;
  Cartridge?: boolean | string; // TS4300: boolean, Dell: "TRUE"/"FALSE"
  ErrorState?: boolean | string; // TS4300: boolean, Dell: "TRUE"/"FALSE"
  FWRevision?: string;
  Generation?: number | string; // Dell returns as string
  Interface?: string;
  LogicalLibrary?: number; // TS4300 field
  Partition?: number; // Dell ML3 field (maps to LogicalLibrary)
  LogicalNumber?: number | string; // Dell returns as string
  MFGSerialNumber?: string;
  Module?: number | string; // Dell returns as string
  PhysicalNumber?: number | string; // Dell returns as string
  Power?: boolean | string; // TS4300: boolean, Dell: "TRUE"/"FALSE"
  Presence?: boolean | string; // TS4300: boolean, Dell: "TRUE"/"FALSE"
  Product?: string;
  SerialNumber?: string;
  Vendor?: string;
  WWNodeName?: string;
}

/**
 * Slot information from inventory
 * Supports both TS4300 (LogicalLibrary) and Dell ML3 (Partition) terminology
 */
export interface TS4300Slot {
  Access?: boolean;
  Barcode?: string;
  Blocked?: boolean;
  Cartridge?: boolean;
  CartridgeEncrypted?: boolean;
  CartridgeGeneration?: number;
  CartridgeSubType?: number;
  CartridgeType?: 'Data' | 'Cleaning';
  LogicalLibrary?: number; // TS4300 terminology
  Partition?: number; // Dell ML3 terminology (maps to LogicalLibrary)
  LogicalNumber?: string;
  Mailslot?: boolean;
  Module?: number;
  PhysicalNumber?: number;
}

/**
 * Library inventory response
 */
export interface TS4300LibraryInventory {
  Drives?: TS4300DriveInventory[];
  Slots?: TS4300Slot[];
}

/**
 * Drive from inventory
 */
export interface TS4300DriveInventory {
  Barcode?: string | null;
  FWRevision?: string;
  LogicalLibrary?: number;
  LogicalNumber?: number;
  Module?: number;
  PhysicalNumber?: number;
  Product?: string;
  SerialNumber?: string;
  Vendor?: string;
}

/**
 * Logical library information
 * Supports both TS4300 and Dell ML3 (Partition) terminology
 */
export interface TS4300LogicalLibrary {
  AutoClean?: boolean;
  BarcodeAlign?: string;
  BarcodeLength?: number;
  EncryptionMode?: string;
  // TS4300 terminology
  LogicalLibraryNumber?: number;
  LunPrimaryDrive?: number;
  LunPrimaryDriveArr?: number[];
  LunPrimaryDrivePhys?: number;
  LunPrimaryDrivePhysArr?: number[];
  // Dell ML3 terminology (aliases)
  PartitionNumber?: number; // Maps to LogicalLibraryNumber
  LunMasterDrive?: number; // Maps to LunPrimaryDrive
  LunMasterDriveArr?: number[]; // Maps to LunPrimaryDriveArr
  LunMasterDrivePhys?: number; // Maps to LunPrimaryDrivePhys
  LunMasterDrivePhysArr?: number[]; // Maps to LunPrimaryDrivePhysArr
  // Common fields
  Micw?: boolean;
  Name?: string;
  NumDrives?: number;
  NumIOSlots?: number;
  NumSlots?: number;
  SerialNumber?: string;
  WWNode?: string;
}

/**
 * Ethernet port configuration
 */
export interface TS4300EthernetPort {
  ipv4Address?: string | null;
  ipv4Assignment?: 'static' | 'dynamic';
  ipv4Gateway?: string | null;
  ipv4Primary?: string | null;
  ipv4Secondary?: string | null;
  ipv4Subnet?: string | null;
  ipv6Address?: string | null;
  ipv6DHCP?: string | null;
  ipv6Gateway?: string | null;
  ipv6Link?: string | null;
  ipv6PrefixLength?: string | null;
  ipv6Primary?: string | null;
  ipv6Secondary?: string | null;
  ipv6StatelessConfig?: string | null;
  ipv6Static?: string | null;
  location?: string;
  macAddress?: string;
  state?: string;
  speedActual?: string;
  duplexActual?: string;
}

/**
 * Accessor information
 */
export interface TS4300Accessor {
  location?: string;
  moves?: number;
  state?: 'online' | 'offline';
}

/**
 * Event information
 */
export interface TS4300Event {
  ID?: string;
  description?: string;
  errorCode?: string;
  location?: string;
  severity?: 'information' | 'warning' | 'error' | 'configuration';
  time?: string;
  type?: 'information' | 'warning' | 'error' | 'configuration';
}

/**
 * Mount history report
 */
export interface TS4300MountHistory {
  barcode?: string;
  compressionRate?: number;
  errorsCorrectedReads?: number;
  errorsCorrectedWrites?: number;
  errorsUncorrectedReads?: number;
  errorsUncorrectedWrites?: number;
  hostIOReads?: number;
  hostIOWrites?: number;
  location?: string;
  logicalLibrary?: string;
  mountTime?: string;
  unmountTime?: string;
}

/**
 * API Error response
 */
export interface TS4300ErrorResponse {
  error: string;
}

/**
 * Generic API response wrapper
 */
export interface TS4300ApiResponse<T = any> {
  data?: T;
  error?: string;
  status?: number;
}

/**
 * Configuration data structure
 */
export interface TS4300Configuration {
  timestamp: string;
  library: TS4300Library;
  logicalLibraries: TS4300LogicalLibrary[];
  drives: TS4300DriveBasic[];
  ethernetPorts: TS4300EthernetPort[];
  accessors: TS4300Accessor[];
  inventory: TS4300LibraryInventory;
  events: TS4300Event[];
  mountHistory: TS4300MountHistory[];
}

/**
 * Health status data structure
 */
export interface TS4300HealthStatus {
  timestamp: string;
  overallStatus: string;
  libraryStatus: string;
  driveStatuses: Record<string, string>;
  accessorStatuses: Record<string, string>;
  criticalEvents: TS4300Event[];
  warnings: TS4300Event[];
  recommendations: string[];
}

/**
 * Performance metrics data structure
 */
export interface TS4300PerformanceMetrics {
  timestamp: string;
  libraryMetrics: {
    slotUtilization: number;
    driveCount: number;
    activeDrives: number;
    mediaCount: number;
    recentEvents: number;
    recentMounts: number;
    totalCapacity: number;
    usedCapacity: number;
    compressionRatio: number;
  };
  driveMetrics: Record<string, {
    utilization: number;
    mounts: number;
    errors: number;
    throughput: number;
  }>;
  accessorMetrics: Record<string, {
    moves: number;
    state: string;
    utilization: number;
  }>;
}

/**
 * Architecture data structure for object hierarchy
 */
export interface TS4300Architecture {
  hostcfgId: string;
  hwType: string;
  items: TS4300ArchitectureItem[];
}

export interface TS4300ArchitectureItem {
  item_id: string;
  label: string;
  subsystem: string;
  hw_type: string;
  parent_id?: string;
  logical_library?: string;
  properties?: Record<string, any>;
}

/**
 * Collector configuration
 */
export interface TS4300CollectorConfig {
  host: string;
  apiPort: number;
  apiUsername: string;
  apiPassword: string;
  hostcfg_id: string;
  libraryType: string;
  collectionInterval?: number;
  timeout?: number;
  retries?: number;
}

/**
 * Data collection result
 */
export interface TS4300CollectionResult {
  success: boolean;
  timestamp: string;
  configuration?: TS4300Configuration;
  healthStatus?: TS4300HealthStatus;
  performance?: TS4300PerformanceMetrics;
  architecture?: TS4300Architecture;
  error?: string;
}

/**
 * Device type detection
 */
export enum DeviceType {
  TS4300 = 'TS4300',
  DELL_ML3 = 'DELL_ML3'
}

/**
 * API endpoint definitions for TS4300 and Dell ML3 (compatible devices)
 *
 * Supports two base paths:
 * - /v1  : IBM TS4300 Tape Library
 * - /rest: Dell EMC ML3 Tape Library (rebrand with same API)
 *
 * The collector auto-detects the correct base path during authentication
 * and converts these /v1 endpoints accordingly.
 */
export const TS4300_API_ENDPOINTS = {
  // Login endpoints - try both variants during authentication
  LOGIN: '/v1/login',
  LOGIN_FALLBACK: '/rest/login',

  // Data endpoints - these use /v1 by default, converted to /rest if needed
  API_VERSION: '/v1/apiversion',
  LIBRARY: '/v1/library',
  LIBRARY_BASEINFO: '/rest/library/baseinfo', // Dell-specific, richer data
  LIBRARY_INVENTORY: '/v1/library/inventory',
  LIBRARY_MEDIAINFO: '/v1/library/mediainfo',
  LOGICAL_LIBRARY_INFO: '/v1/logicalLibrary/information',
  LOGICAL_LIBRARY_INVENTORY: '/v1/logicalLibrary/inventory',
  LOGICAL_LIBRARY_MEDIAINFO: '/v1/logicalLibrary/mediainfo',
  PARTITION_INFO: '/rest/partition/information', // Dell equivalent to LOGICAL_LIBRARY_INFO
  PARTITION_INVENTORY: '/rest/partition/inventory', // Dell equivalent to LOGICAL_LIBRARY_INVENTORY
  PARTITION_MEDIAINFO: '/rest/partition/mediainfo', // Dell equivalent to LOGICAL_LIBRARY_MEDIAINFO
  ETHERNET_PORTS: '/v1/ethernetPorts',
  DRIVES: '/v1/drive',
  DRIVES_INFO: '/v1/drive/information',
  ACCESSORS: '/v1/accessors',
  LIBRARY_STATUS: '/rest/library/status', // Dell alternative for accessor info
  LIBRARY_IO_STATUS: '/rest/library/io_status', // Dell mailslot/IO door status
  LIBRARY_LICENSE: '/rest/library/license', // Dell license information
  EVENTS: '/v1/events', // Only for TS4300, Dell events are not processed
  MOUNT_HISTORY: '/v1/reports/mountHistory'
} as const;

/**
 * API endpoint type
 */
export type TS4300ApiEndpoint = typeof TS4300_API_ENDPOINTS[keyof typeof TS4300_API_ENDPOINTS];

/**
 * Token cache structure for Bearer token management
 * IBM TS4300 has memory leak issue with frequent login calls (https://support.xorux.com/conversation/27556?folder_id=312)
 * Token is valid for 2 hours according to IBM recommendation
 */
export interface TokenCacheData {
  token: string;
  timestamp: number; // Timestamp when token was obtained
  expiresAt: number; // Calculated expiration timestamp
  deviceType?: DeviceType; // Detected device type
  basePath?: string; // API base path (/v1 or /rest)
}

/**
 * Saved cache data structure for TS4300
 * Used for persistence between collection cycles
 */
export interface SavedCacheData {
  timestamp: number;
  tokenCache?: TokenCacheData; // Cached Bearer token
  cartridges: Record<string, any>;
  drives: Record<string, any>;
}