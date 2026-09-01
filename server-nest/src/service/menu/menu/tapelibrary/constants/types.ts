export interface TapeLibraryInfo {
  libraryId: string;
  libraryName: string;
  model: string; // TS4500, TS4300, LTO, etc.
  vendor: string; // IBM, Quantum, HPE, etc.
  frameCount: number;
  totalSlots: number;
  status: 'online' | 'offline' | 'maintenance' | 'error';
}

export interface TapeLibraryFrameInfo {
  frameId: string;
  frameName: string;
  libraryId: string;
  position: string; // F1, F2, F3, etc.
  slotCount: number;
  status: 'online' | 'offline' | 'error';
}

export interface TapeLibraryComponentInfo {
  componentId: string;
  componentName: string;
  frameId: string;
  type: 'slot' | 'drive' | 'ioStation' | 'powerSupply' | 'ethernetPort';
  position: string;
  status: 'healthy' | 'warning' | 'critical' | 'unknown';
}

export interface TapeLibraryLogicalInfo {
  logicalLibraryId: string;
  logicalLibraryName: string;
  parentLibraryId: string;
}

export interface TapeLibraryDriveInfo {
  driveId: string;
  driveName: string;
  logicalLibraryId: string;
  position: string;
  serialNumber: string;
  status: 'online' | 'offline' | 'error' | 'maintenance';
}

export interface TapeLibraryCartridgeInfo {
  cartridgeId: string;
  barcode: string;
  logicalLibraryId?: string;
  type: TapeLibraryCartridgeType;
  status: 'available' | 'mounted' | 'error' | 'expired';
}

export interface TapeLibraryEventInfo {
  eventId: string;
  errorCode?: string;
  description: string;
  time: string;
  user?: string;
  location?: string;
  locationInfo?: any;
  severity: string;
  normalizedSeverity: string;
  severityLevel: number;
  state?: string;
  category: 'hardware' | 'network' | 'security' | 'configuration' | 'system' | 'general';
  priority: number; // 0-100
  impact: 'high' | 'medium' | 'low' | 'minimal';
  relatedComponent?: string;
  recommendedAction?: string;
  processed: boolean;
  processingTimestamp: number;
  source: string;
}

export enum TapeLibraryMenuType {
  CONFIGURATION = 'configuration',
  HEALTH_STATUS = 'health-status',
  UTILIZATION = 'utilization',
  CAPACITY = 'capacity',
  TOTALS = 'totals',
  EVENTS = 'events',
  FRAMES = 'frames',
  CARTRIDGES = 'cartridges',
  TOPOLOGY = 'topology',
  // Cartridge specific
  CARTRIDGES_CLEANING = 'cartridges-cleaning',
  CARTRIDGES_DATA = 'cartridges-data',
  CARTRIDGES_UNASSIGNED = 'cartridges-unassigned'
}

export enum TapeLibraryComponentType {
  SLOT = 'slot',
  DRIVE = 'drive',
  IO_STATION = 'ioStation',
  POWER_SUPPLY = 'powerSupply',
  ETHERNET_PORT = 'ethernetPort',
  ROBOTIC_ACCESSOR = 'roboticAccessor'
}

/**
 * Supported cartridge types in tape libraries
 */
export type TapeLibraryCartridgeType = 'data' | 'cleaning' | 'diagnostic' | 'unassigned' | 'all';