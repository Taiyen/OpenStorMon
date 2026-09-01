/**
 * Switch-Tape Topology Types
 *
 * TypeScript type definitions for SAN Switch → Tape Library topology structures
 * supporting IBM TS4500 SAN-attached tape libraries with Builder Pattern
 */

import { TopologyBox } from '@xormon/common/pageResponse.dto';

/**
 * SAN Switch information for topology
 */
export interface SanSwitch {
  item_id: string;
  label: string;
  vendor: string;
  hwType: string;
  url?: string;
}

/**
 * SAN Port connected to tape devices
 */
export interface SanPort {
  item_id: string;
  label: string;
  wwn: string;        // WWN from storage_mappings (target=false)
  switchId: string;   // Parent switch item_id
  portType: SanPortType;
  url?: string;
}

/**
 * Tape Device (library) that connects to SAN
 */
export interface TapeDevice {
  item_id: string;
  label: string;
  hwType: string;
  vendor: string;
  url?: string;
}

/**
 * Tape Port that connects to SAN
 */
export interface TapeDevicePort {
  item_id: string;
  label: string;
  wwn: string;          // WWN from storage_mappings (target=false)
  deviceId: string;     // Parent tape device item_id
  portType: TapePortType;
  subsystem: string;    // 'port', 'fcport', 'drive', etc.
  url?: string;
}

/**
 * Connection between SAN port and Tape port
 */
export interface SwitchTapeConnection {
  sanPortWwn: string;       // SAN port WWN (source)
  tapePortWwn: string;      // Tape port WWN (destination)
  sanPortId: string;        // SAN port item_id
  tapePortId: string;       // Tape port item_id
  connectionType: 'primary' | 'backup' | 'shared';
}

/**
 * Complete hierarchy for switch-tape topology
 */
export interface SwitchTapeHierarchy {
  switches: SanSwitch[];
  sanPorts: SanPort[];
  tapeDevices: TapeDevice[];
  tapePorts: TapeDevicePort[];
  connections: SwitchTapeConnection[];
}

/**
 * SAN port types
 */
export enum SanPortType {
  FC = 'fcport',
  FE = 'feport',
  GENERIC = 'port',
  SAN = 'sanport'
}

/**
 * Tape port types
 */
export enum TapePortType {
  FC = 'fcport',
  SAS = 'sasport',
  FE = 'feport',
  GENERIC = 'port',
  DRIVE = 'drive',    // Drives can also connect to SAN
  SAN = 'sanport'
}

/**
 * Builder configuration for switch-tape topology
 */
export interface SwitchTapeBuilderConfig {
  itemId?: string;        // Optional specific tape device item_id
  hwType?: string;        // Hardware type filter (e.g., 'ibmts4500')
  limit?: number;         // Limit number of connections shown
  schema?: 'default' | 'template'; // Topology schema type
}

/**
 * Builder result with topology and metadata
 */
export interface SwitchTapeBuildResult {
  topology: TopologyBox;
  connections: SwitchTapeConnection[];
  warnings: string[];
  errors: string[];
  buildTimeMs: number;
  switchCount: number;
  tapeDeviceCount: number;
  connectionCount: number;
}

/**
 * Validation levels for switch-tape topology
 * Re-using ValidationLevel from TapeTopologyTypes to avoid conflicts
 */
import { ValidationLevel, ValidationResult } from './TapeTopologyTypes';

// Re-export for convenience
export { ValidationLevel, ValidationResult };