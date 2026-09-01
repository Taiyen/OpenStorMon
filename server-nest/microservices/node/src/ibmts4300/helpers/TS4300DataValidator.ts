/**
 * TS4300 Data Validator
 *
 * Validates API responses and data integrity for IBM TS4300 Tape Library
 */

/**
 * Validation result interface
 */
export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * TS4300DataValidator class for validating API responses and data structures
 */
export class TS4300DataValidator {

  /**
   * Validate library data structure
   */
  public static validateLibraryData(data: any): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!data) {
      errors.push('Library data is null or undefined');
      return { valid: false, errors, warnings };
    }

    // Check required fields
    if (!data.sn && !data.serialNumber) {
      warnings.push('Library serial number is missing');
    }

    if (!data.firmware && !data.firmwareVersion) {
      warnings.push('Library firmware version is missing');
    }

    if (typeof data.totalCartridges !== 'number' && typeof data.totalSlots !== 'number') {
      warnings.push('Total cartridges/slots count is missing or invalid');
    }

    // Validate status
    if (data.status && typeof data.status !== 'string') {
      errors.push('Library status must be a string');
    }

    // Validate numeric fields
    if (data.totalCartridges !== undefined && (typeof data.totalCartridges !== 'number' || data.totalCartridges < 0)) {
      errors.push('Total cartridges must be a non-negative number');
    }

    if (data.assignedCartridges !== undefined && (typeof data.assignedCartridges !== 'number' || data.assignedCartridges < 0)) {
      errors.push('Assigned cartridges must be a non-negative number');
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Validate drives data structure
   */
  public static validateDrivesData(data: any): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!data) {
      errors.push('Drives data is null or undefined');
      return { valid: false, errors, warnings };
    }

    if (!Array.isArray(data)) {
      errors.push('Drives data must be an array');
      return { valid: false, errors, warnings };
    }

    data.forEach((drive, index) => {
      if (!drive) {
        errors.push(`Drive at index ${index} is null or undefined`);
        return;
      }

      // Check required fields
      if (!drive.sn && !drive.serialNumber) {
        warnings.push(`Drive at index ${index} is missing serial number`);
      }

      if (!drive.location) {
        warnings.push(`Drive at index ${index} is missing location`);
      }

      // Validate state
      if (drive.state && !['loaded', 'unloaded', 'online', 'offline', 'error'].includes(drive.state)) {
        warnings.push(`Drive at index ${index} has invalid state: ${drive.state}`);
      }

      // Validate element address
      if (drive.elementAddress !== undefined && (typeof drive.elementAddress !== 'number' || drive.elementAddress < 0)) {
        errors.push(`Drive at index ${index} has invalid element address`);
      }

      // Validate mounts count
      if (drive.mounts !== undefined && (typeof drive.mounts !== 'number' || drive.mounts < 0)) {
        warnings.push(`Drive at index ${index} has invalid mounts count`);
      }
    });

    return {
      valid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Validate inventory data structure
   */
  public static validateInventoryData(data: any): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!data) {
      errors.push('Inventory data is null or undefined');
      return { valid: false, errors, warnings };
    }

    // Validate drives in inventory
    if (data.Drives) {
      if (!Array.isArray(data.Drives)) {
        errors.push('Inventory drives must be an array');
      } else {
        data.Drives.forEach((drive: any, index: number) => {
          if (!drive.SerialNumber) {
            warnings.push(`Inventory drive at index ${index} is missing serial number`);
          }
        });
      }
    }

    // Validate slots in inventory
    if (data.Slots) {
      if (!Array.isArray(data.Slots)) {
        errors.push('Inventory slots must be an array');
      } else {
        data.Slots.forEach((slot: any, index: number) => {
          if (slot.Cartridge && !slot.Barcode) {
            warnings.push(`Inventory slot at index ${index} has cartridge but no barcode`);
          }

          if (slot.PhysicalNumber !== undefined && (typeof slot.PhysicalNumber !== 'number' || slot.PhysicalNumber < 0)) {
            errors.push(`Inventory slot at index ${index} has invalid physical number`);
          }
        });
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Validate events data structure
   */
  public static validateEventsData(data: any): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!data) {
      warnings.push('Events data is null or undefined');
      return { valid: true, errors, warnings };
    }

    if (!Array.isArray(data)) {
      errors.push('Events data must be an array');
      return { valid: false, errors, warnings };
    }

    data.forEach((event, index) => {
      if (!event) {
        errors.push(`Event at index ${index} is null or undefined`);
        return;
      }

      // Check required fields
      if (!event.ID && !event.id) {
        warnings.push(`Event at index ${index} is missing ID`);
      }

      if (!event.description && !event.message) {
        warnings.push(`Event at index ${index} is missing description/message`);
      }

      // Validate severity
      if (event.severity && !['information', 'warning', 'error', 'critical', 'configuration'].includes(event.severity)) {
        warnings.push(`Event at index ${index} has invalid severity: ${event.severity}`);
      }

      // Validate timestamp
      if (event.time && !this.isValidDate(event.time)) {
        warnings.push(`Event at index ${index} has invalid timestamp: ${event.time}`);
      }
    });

    return {
      valid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Validate logical libraries data structure
   */
  public static validateLogicalLibrariesData(data: any): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!data) {
      warnings.push('Logical libraries data is null or undefined');
      return { valid: true, errors, warnings };
    }

    if (!Array.isArray(data)) {
      errors.push('Logical libraries data must be an array');
      return { valid: false, errors, warnings };
    }

    data.forEach((ll, index) => {
      if (!ll) {
        errors.push(`Logical library at index ${index} is null or undefined`);
        return;
      }

      // Validate logical library number
      if (ll.LogicalLibraryNumber !== undefined && (typeof ll.LogicalLibraryNumber !== 'number' || ll.LogicalLibraryNumber < 0)) {
        errors.push(`Logical library at index ${index} has invalid logical library number`);
      }

      // Validate numeric fields
      ['NumSlots', 'NumDrives', 'NumIOSlots'].forEach(field => {
        if (ll[field] !== undefined && (typeof ll[field] !== 'number' || ll[field] < 0)) {
          warnings.push(`Logical library at index ${index} has invalid ${field}`);
        }
      });

      // Validate boolean fields
      ['AutoClean', 'Micw'].forEach(field => {
        if (ll[field] !== undefined && typeof ll[field] !== 'boolean') {
          warnings.push(`Logical library at index ${index} has invalid ${field} - should be boolean`);
        }
      });
    });

    return {
      valid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Validate ethernet ports data structure
   */
  public static validateEthernetPortsData(data: any): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!data) {
      warnings.push('Ethernet ports data is null or undefined');
      return { valid: true, errors, warnings };
    }

    if (!Array.isArray(data)) {
      errors.push('Ethernet ports data must be an array');
      return { valid: false, errors, warnings };
    }

    data.forEach((port, index) => {
      if (!port) {
        errors.push(`Ethernet port at index ${index} is null or undefined`);
        return;
      }

      // Validate IP assignment
      if (port.ipv4Assignment && !['static', 'dynamic'].includes(port.ipv4Assignment)) {
        warnings.push(`Ethernet port at index ${index} has invalid IP assignment: ${port.ipv4Assignment}`);
      }

      // Validate MAC address format
      if (port.macAddress && !this.isValidMacAddress(port.macAddress)) {
        warnings.push(`Ethernet port at index ${index} has invalid MAC address format: ${port.macAddress}`);
      }

      // Validate IP addresses
      if (port.ipv4Address && !this.isValidIPAddress(port.ipv4Address)) {
        warnings.push(`Ethernet port at index ${index} has invalid IPv4 address: ${port.ipv4Address}`);
      }

      if (port.ipv4Gateway && !this.isValidIPAddress(port.ipv4Gateway)) {
        warnings.push(`Ethernet port at index ${index} has invalid IPv4 gateway: ${port.ipv4Gateway}`);
      }
    });

    return {
      valid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Validate mount history data structure
   */
  public static validateMountHistoryData(data: any): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!data) {
      warnings.push('Mount history data is null or undefined');
      return { valid: true, errors, warnings };
    }

    if (!Array.isArray(data)) {
      errors.push('Mount history data must be an array');
      return { valid: false, errors, warnings };
    }

    data.forEach((mount, index) => {
      if (!mount) {
        errors.push(`Mount history entry at index ${index} is null or undefined`);
        return;
      }

      // Validate timestamps
      if (mount.mountTime && !this.isValidDate(mount.mountTime)) {
        warnings.push(`Mount history entry at index ${index} has invalid mount time: ${mount.mountTime}`);
      }

      if (mount.unmountTime && !this.isValidDate(mount.unmountTime)) {
        warnings.push(`Mount history entry at index ${index} has invalid unmount time: ${mount.unmountTime}`);
      }

      // Validate numeric fields
      ['compressionRate', 'errorsCorrectedReads', 'errorsCorrectedWrites', 'errorsUncorrectedReads', 'errorsUncorrectedWrites']
        .forEach(field => {
          if (mount[field] !== undefined && (typeof mount[field] !== 'number' || mount[field] < 0)) {
            warnings.push(`Mount history entry at index ${index} has invalid ${field}`);
          }
        });
    });

    return {
      valid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Validate complete API response
   */
  public static validateApiResponse(response: any, expectedEndpoint: string): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!response) {
      errors.push('API response is null or undefined');
      return { valid: false, errors, warnings };
    }

    // Check for error responses
    if (response.error) {
      errors.push(`API returned error: ${response.error}`);
      return { valid: false, errors, warnings };
    }

    // Validate based on endpoint
    let validationResult: ValidationResult;

    switch (expectedEndpoint) {
      case '/v1/library':
        validationResult = this.validateLibraryData(response);
        break;
      case '/v1/drive':
        validationResult = this.validateDrivesData(response);
        break;
      case '/v1/library/inventory':
        validationResult = this.validateInventoryData(response);
        break;
      case '/v1/events':
        validationResult = this.validateEventsData(response);
        break;
      case '/v1/logicalLibrary/information':
        validationResult = this.validateLogicalLibrariesData(response);
        break;
      case '/v1/ethernetPorts':
        validationResult = this.validateEthernetPortsData(response);
        break;
      case '/v1/reports/mountHistory':
        validationResult = this.validateMountHistoryData(response);
        break;
      default:
        warnings.push(`No specific validation available for endpoint: ${expectedEndpoint}`);
        return { valid: true, errors, warnings };
    }

    return {
      valid: validationResult.valid && errors.length === 0,
      errors: [...errors, ...validationResult.errors],
      warnings: [...warnings, ...validationResult.warnings]
    };
  }

  /**
   * Helper method to validate date strings
   */
  private static isValidDate(dateString: string): boolean {
    const date = new Date(dateString);
    return !isNaN(date.getTime());
  }

  /**
   * Helper method to validate MAC address format
   */
  private static isValidMacAddress(mac: string): boolean {
    const macRegex = /^([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})$/;
    return macRegex.test(mac);
  }

  /**
   * Helper method to validate IP address format
   */
  private static isValidIPAddress(ip: string): boolean {
    const ipRegex = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
    return ipRegex.test(ip);
  }

  /**
   * Validate data consistency across multiple API responses
   */
  public static validateDataConsistency(collectedData: any): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Check if drive counts match between different APIs
    if (collectedData.drives && collectedData.inventory?.Drives) {
      const apiDriveCount = collectedData.drives.length;
      const inventoryDriveCount = collectedData.inventory.Drives.length;

      if (apiDriveCount !== inventoryDriveCount) {
        warnings.push(`Drive count mismatch: API reports ${apiDriveCount}, inventory reports ${inventoryDriveCount}`);
      }
    }

    // Check if library total cartridges matches inventory
    if (collectedData.library?.totalCartridges && collectedData.inventory?.Slots) {
      const libraryTotal = collectedData.library.totalCartridges;
      const inventoryTotal = collectedData.inventory.Slots.length;

      if (libraryTotal !== inventoryTotal) {
        warnings.push(`Slot count mismatch: Library reports ${libraryTotal}, inventory reports ${inventoryTotal}`);
      }
    }

    // Check for duplicate drive serial numbers
    if (collectedData.drives) {
      const serialNumbers = collectedData.drives.map((drive: any) => drive.sn || drive.serialNumber).filter(Boolean);
      const uniqueSerials = new Set(serialNumbers);

      if (serialNumbers.length !== uniqueSerials.size) {
        warnings.push('Duplicate drive serial numbers detected');
      }
    }

    // Check for duplicate cartridge barcodes
    if (collectedData.inventory?.Slots) {
      const barcodes = collectedData.inventory.Slots
        .filter((slot: any) => slot.Cartridge && slot.Barcode)
        .map((slot: any) => slot.Barcode);
      const uniqueBarcodes = new Set(barcodes);

      if (barcodes.length !== uniqueBarcodes.size) {
        warnings.push('Duplicate cartridge barcodes detected');
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings
    };
  }
}