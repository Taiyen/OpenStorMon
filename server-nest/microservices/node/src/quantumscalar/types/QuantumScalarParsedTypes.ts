/**
 * TypeScript interfaces for parsed QuantumScalar data structures
 * Generated based on XML schema analysis
 */

/**
 * Base coordinate interface used across multiple components
 */
export interface Coordinate {
  column: number;
  frame: number;
  rack: number;
  row: number;
  section: number;
  type: number;
}

/**
 * Base location interface for physical positioning
 */
export interface Location {
  frame: number;
  rack: number;
  slot?: number;
  column?: number;
  row?: number;
  position?: string;
}

/**
 * Blade information interface
 */
export interface ParsedBlade {
  id: number;
  name: string;
  type: string;
  state: number;
  status: number;
  firmwareVersion: string;
  serialNumber: string;
  location: Location;
  driveCount: number;
}

/**
 * Drive type information interface
 */
export interface DriveType {
  domainType: number;
  formFactor: string;
  interface: number;
  productId: string;
  sledType: number;
  vendor: string;
}

/**
 * Drive control path configuration
 */
export interface ControlPath {
  primary: boolean;
  subType: number;
  type: number;
}

/**
 * Drive encryption settings
 */
export interface EncryptionSettings {
  fips: boolean;
  method: number;
}

/**
 * Drive settings interface
 */
export interface DriveSettings {
  bladeAttachedType: number;
  controlPath: ControlPath;
  dataPath: number;
  encryption: EncryptionSettings;
  ipAddress?: string;
  license: number;
}

/**
 * Complete drive information interface
 */
export interface ParsedDrive {
  address: string;
  barcode?: string;
  coordinate: Coordinate;
  driveNumber: number;
  elementAddress: number;
  fipsCapable: boolean;
  firmwareVersion: string;
  identifyOn: boolean;
  logicalSerialNumber: string;
  mediaHomeCoordinate?: Coordinate;
  mode: number;
  owner: string;
  physicalSerialNumber: string;
  portCount: number;
  settings: DriveSettings;
  sledAppFirmwareVersion: string;
  sledBootFirmwareVersion: string;
  sledSerialNumber: string;
  state: number;
  status: number;
  type: DriveType;
}

/**
 * Drive port information interface
 */
export interface ParsedDrivePort {
  driveNumber: number;
  portNumber: number;
  address: string;
  portType: string;
  portSpeed: number;
  state: number;
  status: number;
  wwpn: string;
  wwnn: string;
}

/**
 * Enumeration value interface
 */
export interface EnumValue {
  id: string | number;
  name: string;
  description: string;
}

/**
 * Enumeration definition interface
 */
export interface ParsedEnumeration {
  name: string;
  values: EnumValue[];
}

/**
 * Import/Export station interface
 */
export interface ParsedIeStation {
  id: number;
  name: string;
  type: string;
  state: number;
  status: number;
  capacity: number;
  usedSlots: number;
  location: Location;
}

/**
 * Library element interface
 */
export interface ParsedLibraryElement {
  id: number;
  type: string;
  coordinate: Coordinate;
  state: number;
  status: number;
  partition: string;
  mediaPresent: boolean;
  mediaBarcode?: string;
  driveNumber?: number;
}

/**
 * Library segment interface
 */
export interface ParsedLibrarySegment {
  id: number;
  name: string;
  type: string;
  frame: number;
  rack: number;
  startColumn: number;
  endColumn: number;
  startRow: number;
  endRow: number;
  capacity: number;
  usedSlots: number;
  state: number;
  status: number;
  partition: string;
}

/**
 * Library status interface
 */
export interface ParsedLibraryStatus {
  state: number;
  status: number;
  libraryUpTime: string;
  firmwareVersion: string;
  productId: string;
  vendorId: string;
  serialNumber: string;
  logicalSerialNumber: string;
  name: string;
  mode: number;
  moduleCount: number;
  driveCount: number;
  storageSlotCount: number;
  ieSlotCount: number;
  cleaningSlotCount: number;
  towerCount: number;
  mediaInStorageCount: number;
  mediaInDriveCount: number;
  mediaInIeCount: number;
  cleaningMediaCount: number;
  systemMediaCount: number;
  assignedDriveCount: number;
  assignedStorageSlotCount: number;
  assignedIeSlotCount: number;
  libraryController: string;
  roboticController: string;
  roboticsGeneration: string;
  parkingModules: boolean;
}

/**
 * Magazine interface
 */
export interface ParsedMagazine {
  id: number;
  name: string;
  type: string;
  capacity: number;
  usedSlots: number;
  state: number;
  status: number;
  location: Location;
}

/**
 * Media interface
 */
export interface ParsedMedia {
  barcode: string;
  coordinate: Coordinate;
  mediaType: string;
  partition: string;
  state: number;
  status: number;
  writeProtected: boolean;
  encrypted: boolean;
  capacity: number;
  capacityUnit: string;
  usedCapacity: number;
  mountCount: number;
  lastMountTime: string;
  lastWriteTime: string;
  vendor: string;
  serialNumber: string;
}

/**
 * Partition policy settings interface
 */
export interface PartitionPolicySettings {
  activeVaultEnabled: boolean;
  autoExportEnabled: boolean;
  autoImportEnabled: boolean;
  driveCleaningEnabled: boolean;
  driveFirmwareLevelingEnabled: boolean;
  driveSpoofingEnabled: boolean;
  edlmEnabled: boolean;
  encryptionEnabled: boolean;
}

/**
 * Partition information interface
 */
export interface ParsedPartition {
  id: number;
  name: string;
  ampExtensionsCount: number;
  barcodeReporting: number;
  controlPathProvider: number;
  driveCount: number;
  driveDomainType: number;
  emptyDriveCount: number;
  emptyIeSlotCount: number;
  emptyStorageSlotCount: number;
  emptyXieSlotCount: number;
  ieSlotCount: number;
  mediaCount: number;
  mediaTypeChecking?: string;
  mode: number;
  policySettings: PartitionPolicySettings;
  productId: number;
  serialNumber: string;
  sharedIEMediaCount: number;
  state: number;
  storageSlotCount: number;
  type: number;
  vendorId: number;
  xieSlotCount: number;
}

/**
 * Physical library settings interface
 */
export interface PhysicalLibrarySettings {
  aisleLights: { interval: number };
  autoCleaning?: any;
  autoDriveUnload: { enabled: boolean };
  autoFirmwareUpgrade: { enabled: boolean };
  autoInventory: { enabled: boolean };
  autoWebRequests: { enabled: boolean };
  cliService: { enabled: boolean };
  driveCleaningCount: number;
  driveSerialNumberSpoofing: { enabled: boolean };
  ekmPathDiagnostics: { heartbeatInterval: number };
  extendedIe: { enabled: boolean };
  healthCheck: {
    railInterval: number;
    robotInterval: number;
    towerInterval: number;
  };
  icmpService: { enabled: boolean };
  ipv6: { enabled: boolean };
  libraryDriveCleaning: {
    errorBasedCount: number;
    performanceBasedCount: number;
    rewriteBasedCount: number;
  };
  logicalSystemAddressing: { enabled: boolean };
  sendUsageStatistics: { interval: number };
  serviceLogin: {
    enableLocalAccess: boolean;
    enableRemoteAccess: boolean;
    enableTunnelAccess: boolean;
    enabled: boolean;
    localAccessGranted?: string;
    localAccessTimeout: number;
    remoteAccessGranted?: string;
    remoteAccessTimeout: number;
    serviceUserSession: number;
    tunnelAccessGranted?: string;
    tunnelAccessTimeout: number;
  };
  sessionTimeout: { minutes: number };
  smis: {
    enableSecureSmis: boolean;
    enabled: boolean;
  };
  snmp: {
    communityString: string;
    enableAuthenticationTraps: boolean;
    enableVersion1And2: boolean;
    enableVersion3: boolean;
    enabled: boolean;
  };
  sshService: { enabled: boolean };
  webCamera: { ipAddress?: string };
  xmlInterfaceService: { enabled: boolean };
}

/**
 * Physical library interface
 */
export interface ParsedPhysicalLibrary extends ParsedLibraryStatus {
  phySettings: PhysicalLibrarySettings;
}

/**
 * Drive activity report interface
 */
export interface ParsedDriveActivity {
  driveNumber: number;
  driveSerialNumber: string;
  partition?: string;
  mountCount: number;
  readBytes: number;
  writeBytes: number;
  readTime: number;
  writeTime: number;
  idleTime: number;
  errorCount: number;
  cleaningCount: number;
  lastActivity: string;
}

/**
 * Drive cleaning report interface
 */
export interface ParsedDriveCleaning {
  driveNumber: number;
  driveSerialNumber: string;
  cleaningCount: number;
  lastCleaning: string;
  cleaningInterval: number;
  nextCleaning: string;
  cleaningMedia: string;
  cleaningStatus: string;
}

/**
 * Drive utilization report interface
 */
export interface ParsedDriveUtilization {
  driveNumber: number;
  driveSerialNumber: string;
  utilization: number;
  readUtilization: number;
  writeUtilization: number;
  idleTime: number;
  period: number;
  periodUnit: string;
  reportDate: string;
}

/**
 * Media usage report interface
 */
export interface ParsedMediaUsage {
  barcode: string;
  partition: string;
  mountCount: number;
  readBytes: number;
  writeBytes: number;
  readTime: number;
  writeTime: number;
  lastMount: string;
  lastWrite: string;
  period: number;
  periodUnit: string;
}

/**
 * Partition utilization report interface
 */
export interface ParsedPartitionUtilization {
  partitionName: string;
  driveCount: number;
  storageSlotCount: number;
  ieSlotCount: number;
  mediaCount: number;
  utilization: number;
  driveUtilization: number;
  storageUtilization: number;
  ieUtilization: number;
  reportDate: string;
}

/**
 * Robot capabilities interface
 */
export interface RobotCapabilities {
  canMove: boolean;
  canPick: boolean;
  canPlace: boolean;
}

/**
 * Robot interface
 */
export interface ParsedRobot {
  id: number;
  name: string;
  type: string;
  state: number;
  status: number;
  firmwareVersion: string;
  serialNumber: string;
  location: Location;
  capabilities: RobotCapabilities;
}

/**
 * System date/time interface
 */
export interface ParsedSystemDateTime {
  currentDateTime: string;
  timezone: string;
  ntpEnabled: boolean;
  ntpServer: string;
  daylightSavingTime: boolean;
  format: string;
}

/**
 * System license interface
 */
export interface ParsedSystemLicense {
  id: number;
  name: string;
  type: string;
  state: number;
  status: number;
  expirationDate: string;
  serialNumber: string;
  description: string;
}

/**
 * Complete parsed QuantumScalar data structure
 */
export interface ParsedQuantumScalarData {
  blades?: ParsedBlade[];
  drives?: ParsedDrive[];
  drivesPorts?: ParsedDrivePort[];
  enumerations?: ParsedEnumeration[];
  ieStations?: ParsedIeStation[];
  libraryElements?: ParsedLibraryElement[];
  librarySegments?: ParsedLibrarySegment[];
  libraryStatus?: ParsedLibraryStatus;
  magazines?: ParsedMagazine[];
  media?: ParsedMedia[];
  partitions?: ParsedPartition[];
  physicalLibrary?: ParsedPhysicalLibrary;
  driveActivity?: ParsedDriveActivity[];
  driveCleaning?: ParsedDriveCleaning[];
  driveUtilization?: ParsedDriveUtilization[];
  mediaUsage?: ParsedMediaUsage[];
  partitionUtilization?: ParsedPartitionUtilization[];
  robots?: ParsedRobot[];
  systemDateTime?: ParsedSystemDateTime;
  systemLicenses?: ParsedSystemLicense[];

  // Metadata
  parsingMetadata?: {
    originalFormat: string;
    processingTime: number;
    elementsProcessed: number;
    rootElement?: string;
    timestamp: string;
  };
}