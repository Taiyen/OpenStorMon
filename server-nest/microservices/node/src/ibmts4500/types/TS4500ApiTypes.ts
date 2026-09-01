/**
 * IBM TS4500 API Response Types
 *
 * Type definitions for all API endpoints used in TS4500 monitoring
 */

export interface TS4500LibraryResponse {
  readonly name: string;
  readonly sn: string; // Serial number
  readonly firmware: string;
  readonly mtm: string; // Machine type model
  readonly status: string;
  readonly totalCapacity: number;
  readonly licensedCapacity: number;
  readonly totalCartridges: number;
  readonly assignedCartridges: number;
  readonly totalDrives: number;
  readonly cartridgeAccess: string;
  readonly activeAccessors: string;
  readonly elasticCapacity: string;
  readonly secureCommunications: string;
  readonly autoEjectCleaningCartridges: string;
  readonly vioStatus: string;
  readonly nmaDetection: string;
  readonly capacityUtilThresh: number;
  readonly dualAccessorUtilThresh?: number;
  readonly time: string;
  readonly timezone: string;
  readonly ntpMode: string;
  readonly primaryNtpAddress?: string;
  readonly secondaryNtpAddress?: string;
  readonly location?: string;
  readonly address?: string;
  readonly city?: string;
  readonly state?: string;
  readonly country?: string;
  readonly contact?: string;
  readonly telephone?: string;
  readonly secondaryTelephone?: string;
}

export interface TS4500FrameResponse {
  readonly location: string;
  readonly sn: string;
  readonly mtm: string;
  readonly mediaType: string;
  readonly state: string;
  readonly type: string;
  readonly slots: number;
  readonly cartridges: number;
  readonly drives: number;
  readonly ioStations: number;
  readonly frontDoor: string;
  readonly frontDoorLastChanged?: string;
  readonly rearDoor: string;
  readonly rearDoorLastChanged?: string;
  readonly sideDoor: string;
  readonly sideDoorLastChanged?: string;
}

export interface TS4500DriveResponse {
  readonly location: string;
  readonly sn: string;
  readonly mtm: string;
  readonly state: string;
  readonly interface: string;
  readonly operation: string;
  readonly volser?: string;
  readonly mediaType: string;
  readonly firmware: string;
  readonly elementAddress: number;
  readonly logicalLibrary?: string;
}

export interface TS4500CartridgeResponse {
  readonly volser: string;
  readonly state: string;
  readonly location: string;
  readonly elementAddress: number;
  readonly type: string;
  readonly density?: string;
  readonly encrypted?: string;
  readonly worm?: boolean;
  readonly vendor?: string;
  readonly manufactureDate?: string;
  readonly mountCount?: number;
  readonly usageCount?: number;
  readonly mostRecentUsage?: string;
  readonly lifetimeRemaining?: number;
  readonly logicalLibrary?: string;
  readonly accessible?: string;
  readonly cleansRemaining?: number; // For cleaning cartridges
  readonly mediaType?: string;
}

export interface TS4500EventResponse {
  readonly ID: number;
  readonly time: string;
  readonly severity: string;
  readonly description: string;
  readonly errorCode?: string;
  readonly user?: string;
  readonly location?: string;
  readonly state?: string;
}

export interface TS4500AccessorResponse {
  readonly location: string;
  readonly state: string;
  readonly cartridgeAccess: string;
  readonly driveAccess: string;
  readonly barCodeScans: number;
  readonly getsGripper1: number;
  readonly getsGripper2: number;
  readonly pivots: number;
  readonly putsGripper1: number;
  readonly putsGripper2: number;
  readonly travelX: number;
  readonly travelY: number;
  readonly velocityScalingPivot: number;
  readonly velocityScalingXY: number;
  readonly humidity: number | null;
  readonly temperature: number | null;
  readonly stateReferenceEvent: string | null;
}

export interface TS4500PowerSupplyResponse {
  readonly location: string;
  readonly state: string;
  readonly model?: string;
  readonly serialNumber?: string;
}

export interface TS4500EthernetPortResponse {
  readonly location: string;
  readonly state: string;
  readonly ipAddress?: string;
  readonly macAddress?: string;
}

export interface TS4500PortResponse {
  readonly location: string;
  readonly state: string;
  readonly driveLocation: string;
  readonly speed?: string;
  readonly wwn?: string;
}

export interface TS4500LogicalLibraryResponse {
  readonly name: string;
  readonly mediaType?: string;
  readonly encryptionMethod?: string;
  readonly virtualSlots?: number;
  readonly virtualIOSlots?: number;
}

export interface TS4500LifetimeMetricsResponse {
  readonly volser: string;
  readonly dataWrittenToCartridge: number;
  readonly mounts: number;
  readonly errorsCorrectedRead: number;
  readonly errorsCorrectedWrite: number;
  readonly errorsUncorrectedRead: number;
  readonly errorsUncorrectedWrite: number;
  readonly lifetimeRemaining: number;
}

/**
 * Collected additional data structure
 */
export interface TS4500AdditionalData {
  readonly libraryData: TS4500LibraryResponse;
  readonly frames: readonly TS4500FrameResponse[];
  readonly logicalLibraries: readonly TS4500LogicalLibraryResponse[];
  readonly fcPorts: readonly TS4500PortResponse[];
  readonly sasPorts: readonly TS4500PortResponse[];
  readonly slots: readonly any[]; // Generic slot data
  readonly ioStations: readonly any[];
  readonly powerSupplies: readonly TS4500PowerSupplyResponse[];
  readonly ethernetPorts: readonly TS4500EthernetPortResponse[];
  readonly accessors: readonly TS4500AccessorResponse[];
}

/**
 * Lifetime metrics structure
 */
export interface TS4500LifetimeMetrics {
  readonly data: readonly TS4500LifetimeMetricsResponse[];
  readonly diagnostic: readonly TS4500LifetimeMetricsResponse[];
}