/**
 * Performance Manager for Quantum Scalar Tape Library
 * Manages performance metrics generation for all Quantum Scalar components
 */

import {
  BasePerformanceManager,
  TapeLibraryData,
  TapeLibraryConfig,
  TapeComponentType
} from '../../tape-core';

// Import component handlers
import { QuantumScalarDeviceHandler } from './handlers/QuantumScalarDeviceHandler';
import { QuantumScalarDriveHandler } from './handlers/QuantumScalarDriveHandler';
import { QuantumScalarPartitionHandler } from './handlers/QuantumScalarPartitionHandler';

export class QuantumScalarPerformanceManager extends BasePerformanceManager {

  constructor(config: TapeLibraryConfig, additionalData?: any) {
    super(config);
    this.additionalData = additionalData || {};
  }

  /**
   * Initialize all Quantum Scalar component handlers
   */
  protected initializeHandlers(): void {
    // Register handlers that support performance generation
    this.registerHandler(new QuantumScalarDeviceHandler(this.additionalData));
    this.registerHandler(new QuantumScalarDriveHandler(this.additionalData));
    this.registerHandler(new QuantumScalarPartitionHandler(this.additionalData));
  }

  /**
   * Initialize the result structure for Quantum Scalar
   */
  protected initializeResultStructure(): Record<string, any> {
    return {
      quantumscalar: {}
    };
  }

  /**
   * Get the main result key for Quantum Scalar
   */
  protected getResultKey(): string {
    return 'quantumscalar';
  }

  /**
   * Map component type to section name for Quantum Scalar
   */
  protected getSectionName(componentType: TapeComponentType): string {
    const mapping: Partial<Record<TapeComponentType, string>> = {
      'library': 'device',
      'drives': 'drive',
      'partitions': 'logicallibrary'
    };

    return mapping[componentType] || componentType;
  }
}