/**
 * Tape Topology Types
 *
 * TypeScript type definitions for Tape Library topology structures
 * supporting IBM TS4300/TS4500 and Quantum Scalar systems with Builder Pattern
 */

import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TopologyBox, TopologyGroup, TopologyItem } from '@xormon/common/pageResponse.dto';

/**
 * Supported SAN port types for tape connections
 */
export enum TapePortType {
  FC = 'fcport',           // Fibre Channel ports - primary for tape drives
  SAS = 'sasport',         // SAS ports - for SAS-based tape libraries
  GENERIC = 'port',        // Generic fallback ports
  FE = 'feport',           // Frontend SAN ports
}

/**
 * Tape subsystem types
 */
export enum TapeSubsystem {
  LIBRARY = 'library',
  DEVICE = 'device',
  DRIVE = 'drive',
  PORT = 'port',
  FRAME = 'frame',
  SLOT = 'slot'
}

/**
 * Tape topology types
 */
export enum TapeTopologyType {
  SAN_DRIVES_PORTS = 'san-drives-ports',           // TS4500: Drives <-> Ports (SAN topology)
  LOGICAL_LIBRARIES_DRIVES = 'logical-drives'      // TS4300: LogicalLibraries <-> Drives
}

/**
 * Validation levels for tape topology
 */
export enum ValidationLevel {
  HARD = 'hard',     // Critical for functionality - will cause build failure
  SOFT = 'soft',     // TODO: Warnings logged - topology continues
  BUSINESS = 'business' // TODO: Business rules validation
}

/**
 * Validation result structure
 */
export interface ValidationResult {
  level: ValidationLevel;
  passed: boolean;
  message: string;
  field?: string;
  suggestion?: string;
}

/**
 * Tape Drive information for topology
 */
export interface TapeDrive {
  item_id: string;
  label: string;
  wwn?: string;         // Optional WWN from storage_mappings; ID is always primary
  vendor: string;
  url?: string;
}

/**
 * Tape Logical Library information for topology
 */
export interface TapeLogicalLibrary {
  item_id: string;
  label: string;
  wwn?: string;                   // Optional WWN from storage_mappings
  logicalLibraryNumber?: string;
  logicalLibraryName?: string;
  vendor: string;
  url?: string;
}

/**
 * SAN Port information for topology
 */
export interface TapePort {
  item_id: string;
  label: string;
  logicalLibraryId: string;
  wwpn?: string;        // Optional WWN from storage_mappings.wwn
  portType: TapePortType;
  vendor: string;
  url?: string;
}

/**
 * WWN Connection mapping between drives and ports (TS4500 SAN topology)
 * Note: portWwpn contains WWN from storage_mappings (same pattern as other topologies)
 */
export interface TapeWwnConnection {
  driveId: string;
  portId: string;
  driveWwn?: string;
  portWwpn?: string;    // Optional WWN from storage_mappings for WWN-based resolve
  connectionType: 'primary' | 'secondary' | 'backup';
  quality?: number;     // Connection quality indicator (0-100)
  isWwn: boolean;
}

/**
 * Connection mapping between logical libraries and drives (TS4300 topology)
 * Uses WWN-based identification for robust connections
 */
export interface TapeLogicalLibraryConnection {
  logicalLibraryId: string;   // LogicalLibrary item_id for reference
  driveId: string;            // Drive item_id for reference
  logicalLibraryWwn?: string; // Optional LogicalLibrary WWN from storage_mappings
  driveWwn?: string;          // Optional Drive WWN from storage_mappings
  connectionType: 'assigned' | 'shared' | 'backup';
  quality?: number;           // Connection quality indicator (0-100)
  isWwn: boolean;
}

/**
 * Tape Library hierarchy structure
 */
export interface TapeLibraryHierarchy {
  libraries: TapeLibraryInfo[];
  drives: TapeDrive[];
  ports?: TapePort[];                                    // Optional for TS4500 SAN topology
  logicalLibraries?: TapeLogicalLibrary[];              // Optional for TS4300 library topology
  connections: TapeWwnConnection[] | TapeLogicalLibraryConnection[];  // Union type for different topology types
}

/**
 * Tape Library information
 */
export interface TapeLibraryInfo {
  item_id: string;
  label: string;
  vendor: string;
  hwType: HwTypeKey;
  serialNumber: string;
  model: string;
  status: string;
  totalDrives: number;
  totalPorts: number;
  url?: string;
}

/**
 * Builder configuration options
 */
export interface TapeTopologyBuilderConfig {
  vendor: string;
  hwType: HwTypeKey;
  topologyType?: TapeTopologyType;  // Auto-detected if not specified
  maxConnections?: number;
}

/**
 * Builder result with validation details
 */
export interface TapeTopologyBuildResult {
  topology: TopologyBox;
  validations: ValidationResult[];
  warnings: string[];
  errors: string[];
  buildTimeMs: number;
}

/**
 * Connection quality metrics
 */
export interface ConnectionQuality {
  wwn: string;
  quality: number;
  factors: {
    pathCount: number;
    latency?: number;
    errorRate?: number;
    historicalReliability?: number;
  };
}

/**
 * Extended topology item for tape systems
 */
export interface TapeTopologyItem extends TopologyItem {
  vendor?: string;
  portType?: TapePortType;
  interface?: string;
  serialNumber?: string;
  wwn?: string;
  wwpn?: string;
  wwnn?: string;
  status?: string;
  connectionQuality?: number;
}

/**
 * Extended topology group for tape systems
 */
export interface TapeTopologyGroup extends TopologyGroup {
  vendor?: string;
  portType?: TapePortType;
  totalConnections?: number;
  healthyConnections?: number;
}