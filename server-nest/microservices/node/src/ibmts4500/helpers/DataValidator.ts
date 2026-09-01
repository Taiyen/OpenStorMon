/**
 * Data Validator Helper
 *
 * Type guards and validation methods for API responses
 */

import {
  TS4500LibraryResponse,
  TS4500FrameResponse,
  TS4500DriveResponse,
  TS4500CartridgeResponse,
  TS4500AdditionalData,
  TS4500LifetimeMetrics
} from '../types/TS4500ApiTypes';
import { TapeLibraryData } from '../../tape-core';

/**
 * Validation result for type checking
 */
export interface ValidationResult {
  readonly isValid: boolean;
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
}

/**
 * DataValidator class for type guards and validation
 */
export class DataValidator {

  /**
   * Validate library response data
   */
  public static validateLibraryResponse(data: any): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!data) {
      errors.push('Library data is null or undefined');
      return { isValid: false, errors, warnings };
    }

    // Required fields validation
    if (!data.sn) {
      errors.push('Library serial number (sn) is required');
    }

    if (!data.name) {
      warnings.push('Library name is missing');
    }

    if (!data.status) {
      warnings.push('Library status is missing');
    }

    // Numeric fields validation
    if (typeof data.totalCapacity !== 'number' || data.totalCapacity < 0) {
      warnings.push('Invalid totalCapacity value');
    }

    if (typeof data.licensedCapacity !== 'number' || data.licensedCapacity < 0) {
      warnings.push('Invalid licensedCapacity value');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Type guard for library response
   */
  public static isValidLibraryResponse(data: any): data is TS4500LibraryResponse {
    return this.validateLibraryResponse(data).isValid;
  }

  /**
   * Validate frame response data
   */
  public static validateFrameResponse(data: any): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!data) {
      errors.push('Frame data is null or undefined');
      return { isValid: false, errors, warnings };
    }

    // Required fields validation
    if (!data.location) {
      errors.push('Frame location is required');
    }

    if (!data.state) {
      warnings.push('Frame state is missing');
    }

    // Numeric fields validation
    if (typeof data.slots !== 'number' || data.slots < 0) {
      warnings.push('Invalid slots value');
    }

    if (typeof data.cartridges !== 'number' || data.cartridges < 0) {
      warnings.push('Invalid cartridges value');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Type guard for frame response
   */
  public static isValidFrameResponse(data: any): data is TS4500FrameResponse {
    return this.validateFrameResponse(data).isValid;
  }

  /**
   * Validate drive response data
   */
  public static validateDriveResponse(data: any): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!data) {
      errors.push('Drive data is null or undefined');
      return { isValid: false, errors, warnings };
    }

    // Required fields validation
    if (!data.location) {
      errors.push('Drive location is required');
    }

    if (!data.sn) {
      warnings.push('Drive serial number is missing');
    }

    if (!data.state) {
      warnings.push('Drive state is missing');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Type guard for drive response
   */
  public static isValidDriveResponse(data: any): data is TS4500DriveResponse {
    return this.validateDriveResponse(data).isValid;
  }

  /**
   * Validate cartridge response data
   */
  public static validateCartridgeResponse(data: any): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!data) {
      errors.push('Cartridge data is null or undefined');
      return { isValid: false, errors, warnings };
    }

    // Required fields validation
    if (!data.volser) {
      errors.push('Cartridge volser is required');
    }

    if (!data.location) {
      warnings.push('Cartridge location is missing');
    }

    if (!data.state) {
      warnings.push('Cartridge state is missing');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Type guard for cartridge response
   */
  public static isValidCartridgeResponse(data: any): data is TS4500CartridgeResponse {
    return this.validateCartridgeResponse(data).isValid;
  }

  /**
   * Validate tape library data structure
   */
  public static validateTapeLibraryData(data: any): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!data) {
      errors.push('TapeLibraryData is null or undefined');
      return { isValid: false, errors, warnings };
    }

    // Validate library object
    if (!data.library) {
      errors.push('Library object is required');
    } else {
      if (!data.library.serialNumber) {
        errors.push('Library serial number is required');
      }
      if (!data.library.model) {
        warnings.push('Library model is missing');
      }
    }

    // Validate drives array
    if (!Array.isArray(data.drives)) {
      warnings.push('Drives should be an array');
    }

    // Validate media array
    if (!Array.isArray(data.media)) {
      warnings.push('Media should be an array');
    }

    // Validate events array
    if (!Array.isArray(data.events)) {
      warnings.push('Events should be an array');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Type guard for tape library data
   */
  public static isValidTapeLibraryData(data: any): data is TapeLibraryData {
    return this.validateTapeLibraryData(data).isValid;
  }

  /**
   * Validate additional data structure
   */
  public static validateAdditionalData(data: any): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!data) {
      errors.push('Additional data is null or undefined');
      return { isValid: false, errors, warnings };
    }

    // Check for required arrays
    const requiredArrays = ['frames', 'logicalLibraries', 'fcPorts', 'sasPorts', 'powerSupplies', 'accessors'];

    for (const arrayName of requiredArrays) {
      if (!Array.isArray(data[arrayName])) {
        warnings.push(`${arrayName} should be an array`);
      }
    }

    // Validate library data object
    if (!data.libraryData) {
      warnings.push('Library data object is missing');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Type guard for additional data
   */
  public static isValidAdditionalData(data: any): data is TS4500AdditionalData {
    return this.validateAdditionalData(data).isValid;
  }

  /**
   * Validate lifetime metrics structure
   */
  public static validateLifetimeMetrics(data: any): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!data) {
      errors.push('Lifetime metrics data is null or undefined');
      return { isValid: false, errors, warnings };
    }

    // Check for required arrays
    if (!Array.isArray(data.data)) {
      warnings.push('Data metrics should be an array');
    }

    if (!Array.isArray(data.diagnostic)) {
      warnings.push('Diagnostic metrics should be an array');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Type guard for lifetime metrics
   */
  public static isValidLifetimeMetrics(data: any): data is TS4500LifetimeMetrics {
    return this.validateLifetimeMetrics(data).isValid;
  }

  /**
   * Sanitize string input with fallback
   */
  public static sanitizeString(value: any, fallback: string = 'Unknown'): string {
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }
    return fallback;
  }

  /**
   * Sanitize numeric input with fallback
   */
  public static sanitizeNumber(value: any, fallback: number = 0): number {
    if (typeof value === 'number' && !isNaN(value) && isFinite(value)) {
      return value;
    }

    if (typeof value === 'string') {
      const parsed = parseFloat(value);
      if (!isNaN(parsed) && isFinite(parsed)) {
        return parsed;
      }
    }

    return fallback;
  }

  /**
   * Sanitize boolean input with fallback
   */
  public static sanitizeBoolean(value: any, fallback: boolean = false): boolean {
    if (typeof value === 'boolean') {
      return value;
    }

    if (typeof value === 'string') {
      const lowerValue = value.toLowerCase();
      if (lowerValue === 'true' || lowerValue === 'yes' || lowerValue === 'enabled') {
        return true;
      }
      if (lowerValue === 'false' || lowerValue === 'no' || lowerValue === 'disabled') {
        return false;
      }
    }

    return fallback;
  }

  /**
   * Sanitize array input with fallback
   */
  public static sanitizeArray<T>(value: any, fallback: T[] = []): T[] {
    if (Array.isArray(value)) {
      return value;
    }
    return fallback;
  }

  /**
   * Extract frame identifier from location string
   */
  public static extractFrameId(location: string): string {
    if (!location || typeof location !== 'string') {
      return 'Unknown';
    }

    // Extract frame identifier from location pattern
    // Examples: "slot_F1C3R4" -> "F1", "frame_F2" -> "F2"
    const match = location.match(/F(\d+)/i);
    return match ? `F${match[1]}` : location;
  }

  /**
   * Validate and normalize status string
   */
  public static normalizeStatus(status: any): string {
    const statusStr = this.sanitizeString(status, 'unknown').toLowerCase();

    // Common status normalization
    const statusMap: Record<string, string> = {
      'online': 'online',
      'normal': 'normal',
      'ok': 'ok',
      'ready': 'ready',
      'offline': 'offline',
      'failed': 'failed',
      'error': 'error',
      'warning': 'warning',
      'unknown': 'unknown'
    };

    return statusMap[statusStr] || statusStr;
  }

  /**
   * Check if object has required properties
   */
  public static hasRequiredProperties(obj: any, requiredProps: readonly string[]): boolean {
    if (!obj || typeof obj !== 'object') {
      return false;
    }

    return requiredProps.every(prop => obj.hasOwnProperty(prop) && obj[prop] !== null && obj[prop] !== undefined);
  }

  /**
   * Safe property access with fallback
   */
  public static safeGet<T>(obj: any, path: string, fallback: T): T {
    try {
      const keys = path.split('.');
      let current = obj;

      for (const key of keys) {
        if (current && typeof current === 'object' && key in current) {
          current = current[key];
        } else {
          return fallback;
        }
      }

      return current !== null && current !== undefined ? current : fallback;
    } catch {
      return fallback;
    }
  }
}