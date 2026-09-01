/**
 * Configuration Output Types
 *
 * Type definitions for the enhanced configuration structures
 */

export interface LibraryConfiguration {
  readonly timestamp: string;
  readonly type: 'library';

  // Basic identification - MAINTAIN COMPATIBILITY
  readonly name: string;
  readonly serialNumber: string;
  readonly firmwareVersion: string;
  readonly model: string;
  readonly mtm: string;

  // Status information with IBM descriptions
  readonly status: string;
  readonly normalizedStatus: string;
  readonly statusSeverity: string;
  readonly statusDescription: string;
  readonly requiresAttention: boolean;

  // Capacity information - MAINTAIN COMPATIBILITY
  readonly totalSlots: number;
  readonly usedSlots: number;
  readonly totalDrives: number;
  readonly totalCapacity: number;
  readonly licensedCapacity: number;
  readonly totalCartridges: number;
  readonly assignedCartridges: number;

  // Utilization metrics
  readonly slotUtilization: number;
  readonly capacityUtilization: number;

  // Access and operational settings
  readonly cartridgeAccess: string;
  readonly activeAccessors: string;
  readonly elasticCapacity: string;

  // Security and communications
  readonly secureCommunications: string;
  readonly autoEjectCleaningCartridges: string;

  // Monitoring and detection
  readonly vioStatus: string;
  readonly nmaDetection: string;

  // Threshold settings
  readonly capacityUtilThresh: number;
  readonly dualAccessorUtilThresh?: number;

  // Time and NTP configuration
  readonly time: string;
  readonly timezone: string;
  readonly ntpMode: string;
  readonly primaryNtpAddress?: string;
  readonly secondaryNtpAddress?: string;

  // Physical location information
  readonly location?: string;
  readonly address?: string;
  readonly city?: string;
  readonly state?: string;
  readonly country?: string;

  // Contact information
  readonly contact?: string;
  readonly telephone?: string;
  readonly secondaryTelephone?: string;
}

export interface FrameConfiguration {
  readonly timestamp: string;
  readonly type: 'frame';

  // Basic identification
  readonly location: string;
  readonly frameIdentifier: string;
  readonly serialNumber: string;
  readonly model: string;
  readonly mtm: string;
  readonly mediaType: string;

  // Status information with IBM descriptions
  readonly state: string;
  readonly normalizedStatus: string;
  readonly statusSeverity: string;
  readonly statusDescription: string;
  readonly requiresAttention: boolean;

  // Frame type information with description
  readonly frameType: string;
  readonly frameTypeDescription: string;

  // Capacity and utilization
  readonly slots: number;
  readonly cartridges: number;
  readonly slotUtilization: number;
  readonly drives: number;
  readonly ioStations: number;

  // Door status information
  readonly doorStatus: DoorStatusInfo;

  // Calculated fields
  readonly driveCount: number;
  readonly componentSummary: ComponentSummary;

  // Capacity analysis
  readonly capacityAnalysis: CapacityAnalysis;

  // Operational status
  readonly operationalStatus: OperationalStatus;
}

export interface DoorStatusInfo {
  readonly frontDoor: DoorInfo;
  readonly rearDoor: DoorInfo;
  readonly sideDoor: DoorInfo;
}

export interface DoorInfo {
  readonly state: string;
  readonly lastChanged?: string;
  readonly description: string;
}

export interface ComponentSummary {
  readonly drives: number;
  readonly powerSupplies: number;
  readonly ethernetPorts: number;
  readonly ioStations: number;
}

export interface CapacityAnalysis {
  readonly totalSlots: number;
  readonly usedSlots: number;
  readonly freeSlots: number;
  readonly utilizationPercentage: number;
  readonly utilizationLevel: 'low' | 'medium' | 'high';
}

export interface OperationalStatus {
  readonly cartridgeMovementAllowed: boolean;
  readonly serviceMode: boolean;
  readonly calibrationNeeded: boolean;
  readonly doorIssues: boolean;
}

export interface ConfigurationSummary {
  readonly timestamp: string;
  readonly overallHealth: 'healthy' | 'attention_required';
  readonly libraryStatus: StatusInfo;

  readonly components: ComponentCounts;
  readonly capacity: CapacitySummary;
  readonly statusDistribution: StatusDistribution;
  readonly issuesAndAlerts: IssuesAndAlerts;
  readonly metadata: ConfigurationMetadata;
}

export interface StatusInfo {
  readonly originalStatus: string;
  readonly normalizedStatus: string;
  readonly severity: string;
  readonly description: string;
  readonly requiresAttention: boolean;
}

export interface ComponentCounts {
  readonly frames: number;
  readonly logicalLibraries: number;
  readonly drives: number;
  readonly cartridges: number;
  readonly events: number;
}

export interface CapacitySummary {
  readonly totalSlots: number;
  readonly totalCartridges: number;
  readonly totalDrives: number;
  readonly totalIoStations: number;
  readonly overallUtilization: number;
  readonly utilizationLevel: 'low' | 'medium' | 'high';
}

export interface StatusDistribution {
  readonly library: StatusInfo;
  readonly frames: FrameStatusDistribution;
}

export interface FrameStatusDistribution {
  readonly total: number;
  readonly ok: number;
  readonly warning: number;
  readonly error: number;
  readonly critical: number;
  readonly unknown: number;
}

export interface IssuesAndAlerts {
  readonly framesRequiringAttention: FrameIssue[];
  readonly doorStatusSummary: DoorStatusSummary;
  readonly criticalEvents: number;
  readonly warningEvents: number;
}

export interface FrameIssue {
  readonly location: string;
  readonly state: string;
  readonly issue: string;
}

export interface DoorStatusSummary {
  readonly framesWithOpenDoors: number;
  readonly details: DoorDetails[];
}

export interface DoorDetails {
  readonly location: string;
  readonly frontDoor: string;
  readonly rearDoor: string;
  readonly sideDoor: string;
}

export interface ConfigurationMetadata {
  readonly collectionTimestamp: string;
  readonly configurationGenerated: string;
  readonly apiEndpointsUsed: readonly string[];
}

/**
 * Complete configuration output structure
 */
export interface TS4500Configuration {
  readonly timestamp: string;
  readonly configuration: Record<string, LibraryConfiguration | FrameConfiguration>;
  readonly summary: ConfigurationSummary;
  readonly statusMappings: {
    readonly library: Record<string, any>;
    readonly frame: Record<string, any>;
    readonly frameTypes: Record<string, any>;
  };
}