/**
 * Tape Topology Validation System
 *
 * Validation system for Tape Builder:
 * - HARD validation: Critical for functionality (drives, vendor)
 */

import { vendorsTape } from '@xormon/common/constants/vendors.constants';
import { TapeDrive, TapePort, ValidationLevel, ValidationResult, TapeWwnConnection } from './TapeTopologyTypes';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';

/**
 * Base validator interface
 */
export interface ITapeValidator {
  validate(data: any): ValidationResult[];
}

/**
 * Hard validation - critical for functionality
 */
export class TapeHardValidator implements ITapeValidator {

  validate(data: { drives: TapeDrive[], ports?: TapePort[], vendor: string, hwType: HwTypeKey }): ValidationResult[] {
    const results: ValidationResult[] = [];

    // Critical: Must have drives
    if (!data.drives || data.drives.length === 0) {
      results.push({
        level: ValidationLevel.HARD,
        passed: false,
        message: 'No tape drives found - topology cannot be built',
        field: 'drives',
        suggestion: 'Ensure tape library has configured drives'
      });
    }

    // Critical: Must have valid vendor
    if (!data.vendor || !Object.values(vendorsTape).find(v => v.label === data.vendor)) {
      results.push({
        level: ValidationLevel.HARD,
        passed: false,
        message: `Invalid or missing vendor: ${data.vendor}`,
        field: 'vendor',
        suggestion: 'Specify valid vendor (IBM or Quantum)'
      });
    }

    // Critical: Must have valid hw_type
    if (!data.hwType || !Object.values(HwTypeKey).includes(data.hwType)) {
      results.push({
        level: ValidationLevel.HARD,
        passed: false,
        message: `Invalid or missing hw_type: ${data.hwType}`,
        field: 'hwType',
        suggestion: 'Specify valid hardware type (ibmts4500, ibmts4300, quantumscalar)'
      });
    }

    // Critical: All drives must have required fields
    data.drives?.forEach((drive, index) => {
      if (!drive.item_id) {
        results.push({
          level: ValidationLevel.HARD,
          passed: false,
          message: `Drive ${index} missing item_id`,
          field: `drives[${index}].item_id`,
          suggestion: 'Ensure all drives have unique item_id'
        });
      }

    });

    // Critical: Check for duplicate WWNs - causes topology build failures
    if (data.drives && data.drives.length > 0) {
      const wwnMap = new Map<string, number>();
      const duplicateWwns: string[] = [];

      data.drives.forEach((drive, index) => {
        if (drive.wwn) {
          if (wwnMap.has(drive.wwn)) {
            duplicateWwns.push(drive.wwn);
          } else {
            wwnMap.set(drive.wwn, index);
          }
        }
      });

      duplicateWwns.forEach(wwn => {
        const duplicateDrives = data.drives.filter(d => d.wwn === wwn);
        results.push({
          level: ValidationLevel.HARD,
          passed: false,
          message: `Duplicate WWN '${wwn}' found in drives: ${duplicateDrives.map(d => d.label).join(', ')}`,
          field: 'drives.wwn',
          suggestion: 'Each drive must have unique WWN - check storage mapping configuration'
        });
      });
    }

    // Critical: Check for duplicate item_ids - causes topology build failures
    if (data.drives && data.drives.length > 0) {
      const itemIdMap = new Map<string, number>();
      const duplicateItemIds: string[] = [];

      data.drives.forEach((drive, index) => {
        if (drive.item_id) {
          if (itemIdMap.has(drive.item_id)) {
            duplicateItemIds.push(drive.item_id);
          } else {
            itemIdMap.set(drive.item_id, index);
          }
        }
      });

      duplicateItemIds.forEach(itemId => {
        const duplicateDrives = data.drives.filter(d => d.item_id === itemId);
        results.push({
          level: ValidationLevel.HARD,
          passed: false,
          message: `Duplicate item_id '${itemId}' found in drives: ${duplicateDrives.map(d => d.label).join(', ')}`,
          field: 'drives.item_id',
          suggestion: 'Each drive must have unique item_id - check device configuration'
        });
      });
    }

    // Critical: Check for duplicate port WWNs (if ports are present)
    if (data.ports && data.ports.length > 0) {
      const portWwnMap = new Map<string, number>();
      const duplicatePortWwns: string[] = [];

      data.ports.forEach((port, index) => {
        if (port.wwpn) {
          if (portWwnMap.has(port.wwpn)) {
            duplicatePortWwns.push(port.wwpn);
          } else {
            portWwnMap.set(port.wwpn, index);
          }
        }
      });

      duplicatePortWwns.forEach(wwpn => {
        const duplicatePorts = data.ports.filter(p => p.wwpn === wwpn);
        results.push({
          level: ValidationLevel.HARD,
          passed: false,
          message: `Duplicate port WWN '${wwpn}' found in ports: ${duplicatePorts.map(p => p.label).join(', ')}`,
          field: 'ports.wwpn',
          suggestion: 'Each port must have unique WWN - check storage mapping configuration'
        });
      });
    }

    return results;
  }
}

/**
 * Combined validation orchestrator
 */
export class TapeValidationOrchestrator {
  private hardValidator: TapeHardValidator;

  constructor() {
    this.hardValidator = new TapeHardValidator();
  }

  /**
   * Run all validation levels
   */
  validateAll(data: {
    drives: TapeDrive[],
    ports: TapePort[],
    connections: TapeWwnConnection[],
    vendor: string,
    hwType: HwTypeKey,
  }): ValidationResult[] {
    const allResults: ValidationResult[] = [];

    // Always run hard validation
    allResults.push(...this.hardValidator.validate({
      drives: data.drives,
      ports: data.ports,
      vendor: data.vendor,
      hwType: data.hwType
    }));

    return allResults;
  }

  /**
   * Check if hard validation passed (no build-blocking errors)
   */
  hasHardFailures(validations: ValidationResult[]): boolean {
    return validations.some(v => v.level === ValidationLevel.HARD && !v.passed);
  }

  /**
   * Get validation summary
   */
  getSummary(validations: ValidationResult[]): {
    hardFailures: number,
    canBuild: boolean
  } {
    const hardFailures = validations.filter(v => v.level === ValidationLevel.HARD && !v.passed).length;

    return {
      hardFailures,
      canBuild: hardFailures === 0
    };
  }
}