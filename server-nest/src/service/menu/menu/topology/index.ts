/**
 * Topology System - Main Export Index
 *
 * Exports all components of the Topology Builder Pattern systems:
 * - Tape Topology (tape-topology-v2)
 * - Switch-Tape Topology (switch-tape)
 */
// Types and Interfaces
export {
  TapePortType,
  ValidationLevel,
  type TapeTopologyBuildResult,
  type TapeLibraryHierarchy,
  type TapeTopologyBuilderConfig
} from './types/TapeTopologyTypes';
export {
  SanPortType,
  type SwitchTapeBuildResult,
  type SwitchTapeHierarchy,
  type SwitchTapeBuilderConfig
} from './types/SwitchTapeTopologyTypes';

export * from './types/TapeValidation';

// Builder Pattern Implementation
export { TapeTopologyBuilder } from './builders/TapeTopologyBuilder';
export { SwitchTapeTopologyBuilder } from './builders/SwitchTapeTopologyBuilder';

// Factory for Data Access
export { TapeTopologyFactory } from './factories/TapeTopologyFactory';
export { SwitchTapeTopologyFactory } from './factories/SwitchTapeTopologyFactory';