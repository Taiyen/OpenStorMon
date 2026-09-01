/**
 * Data Validator for Quantum Scalar
 * Validates data structures and formats
 */

/**
 * Validation result interface
 */
export interface ValidationResult {
  readonly isValid: boolean;
  readonly errors: string[];
  readonly warnings: string[];
}

/**
 * Data Validator for Quantum Scalar components
 */
export class DataValidator {
  /**
   * Validate library data structure
   */
  public static validateLibraryData(data: any): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!data) {
      errors.push('Library data is null or undefined');
      return { isValid: false, errors, warnings };
    }

    // Required fields
    if (!data.name) {
      errors.push('Library name is required');
    }

    if (!data.serialNumber) {
      errors.push('Library serial number is required');
    }

    if (!data.productId) {
      errors.push('Library product ID is required');
    }

    if (!data.firmwareVersion) {
      errors.push('Library firmware version is required');
    }

    // Optional fields with warnings
    if (!data.mode) {
      warnings.push('Library mode is not specified');
    }

    if (!data.state) {
      warnings.push('Library state is not specified');
    }

    if (!data.libraryUpTime) {
      warnings.push('Library uptime is not specified');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Validate drive data structure
   */
  public static validateDriveData(drive: any): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!drive) {
      errors.push('Drive data is null or undefined');
      return { isValid: false, errors, warnings };
    }

    // Required fields
    if (!drive.physicalSerialNumber) {
      errors.push('Drive physical serial number is required');
    }

    if (!drive.logicalSerialNumber) {
      errors.push('Drive logical serial number is required');
    }

    if (!drive.address) {
      errors.push('Drive address (WWPN) is required');
    }

    if (!drive.firmwareVersion) {
      errors.push('Drive firmware version is required');
    }

    // Optional fields with warnings
    if (!drive.mode) {
      warnings.push('Drive mode is not specified');
    }

    if (!drive.state) {
      warnings.push('Drive state is not specified');
    }

    if (!drive.status) {
      warnings.push('Drive status is not specified');
    }

    if (!drive.type) {
      warnings.push('Drive type information is not specified');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Validate media data structure
   */
  public static validateMediaData(media: any): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!media) {
      errors.push('Media data is null or undefined');
      return { isValid: false, errors, warnings };
    }

    // Required fields
    if (!media.barcode) {
      errors.push('Media barcode is required');
    }

    if (!media.mediaType) {
      errors.push('Media type is required');
    }

    // Optional fields with warnings
    if (!media.coordinate) {
      warnings.push('Media coordinate is not specified');
    }

    if (!media.elementAddress) {
      warnings.push('Media element address is not specified');
    }

    if (!media.accessStatus) {
      warnings.push('Media access status is not specified');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Validate partition data structure
   */
  public static validatePartitionData(partition: any): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!partition) {
      errors.push('Partition data is null or undefined');
      return { isValid: false, errors, warnings };
    }

    // Required fields
    if (!partition.name) {
      errors.push('Partition name is required');
    }

    if (!partition.id) {
      errors.push('Partition ID is required');
    }

    if (!partition.type) {
      errors.push('Partition type is required');
    }

    // Optional fields with warnings
    if (!partition.mode) {
      warnings.push('Partition mode is not specified');
    }

    if (!partition.state) {
      warnings.push('Partition state is not specified');
    }

    if (!partition.driveCount) {
      warnings.push('Partition drive count is not specified');
    }

    if (!partition.storageSlotCount) {
      warnings.push('Partition storage slot count is not specified');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Validate robot data structure
   */
  public static validateRobotData(robot: any): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!robot) {
      errors.push('Robot data is null or undefined');
      return { isValid: false, errors, warnings };
    }

    // Required fields
    if (!robot.serialNumber) {
      errors.push('Robot serial number is required');
    }

    if (!robot.location) {
      errors.push('Robot location is required');
    }

    // Optional fields with warnings
    if (!robot.status) {
      warnings.push('Robot status is not specified');
    }

    if (!robot.state) {
      warnings.push('Robot state is not specified');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Validate tower data structure
   */
  public static validateTowerData(tower: any): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!tower) {
      errors.push('Tower data is null or undefined');
      return { isValid: false, errors, warnings };
    }

    // Required fields
    if (!tower.frameNumber) {
      errors.push('Tower frame number is required');
    }

    // Optional fields with warnings
    if (!tower.status) {
      warnings.push('Tower status is not specified');
    }

    if (!tower.state) {
      warnings.push('Tower state is not specified');
    }

    if (!tower.mode) {
      warnings.push('Tower mode is not specified');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Validate element data structure
   */
  public static validateElementData(element: any): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!element) {
      errors.push('Element data is null or undefined');
      return { isValid: false, errors, warnings };
    }

    // Required fields
    if (!element.coordinate) {
      errors.push('Element coordinate is required');
    }

    if (!element.address) {
      errors.push('Element address is required');
    }

    // Optional fields with warnings
    if (!element.status) {
      warnings.push('Element status is not specified');
    }

    if (!element.owner) {
      warnings.push('Element owner is not specified');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Validate coordinate structure
   */
  public static validateCoordinate(coordinate: any): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!coordinate) {
      errors.push('Coordinate is null or undefined');
      return { isValid: false, errors, warnings };
    }

    // Required fields
    if (coordinate.frame === undefined || coordinate.frame === null) {
      errors.push('Frame number is required');
    }

    if (coordinate.rack === undefined || coordinate.rack === null) {
      errors.push('Rack number is required');
    }

    if (coordinate.section === undefined || coordinate.section === null) {
      errors.push('Section number is required');
    }

    if (coordinate.column === undefined || coordinate.column === null) {
      errors.push('Column number is required');
    }

    if (coordinate.row === undefined || coordinate.row === null) {
      errors.push('Row number is required');
    }

    if (coordinate.type === undefined || coordinate.type === null) {
      errors.push('Element type is required');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Validate status code format
   */
  public static validateStatusCode(status: any, validCodes: string[]): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (status === undefined || status === null) {
      errors.push('Status code is required');
      return { isValid: false, errors, warnings };
    }

    const statusString = String(status);
    if (!validCodes.includes(statusString)) {
      errors.push(`Invalid status code: ${statusString}. Valid codes: ${validCodes.join(', ')}`);
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Validate numeric range
   */
  public static validateNumericRange(
    value: any,
    min: number,
    max: number,
    fieldName: string
  ): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (value === undefined || value === null) {
      errors.push(`${fieldName} is required`);
      return { isValid: false, errors, warnings };
    }

    const numValue = Number(value);
    if (isNaN(numValue)) {
      errors.push(`${fieldName} must be a valid number`);
      return { isValid: false, errors, warnings };
    }

    if (numValue < min) {
      errors.push(`${fieldName} must be at least ${min}`);
    }

    if (numValue > max) {
      errors.push(`${fieldName} must be at most ${max}`);
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Validate string length
   */
  public static validateStringLength(
    value: any,
    minLength: number,
    maxLength: number,
    fieldName: string
  ): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (value === undefined || value === null) {
      errors.push(`${fieldName} is required`);
      return { isValid: false, errors, warnings };
    }

    const stringValue = String(value);
    if (stringValue.length < minLength) {
      errors.push(`${fieldName} must be at least ${minLength} characters long`);
    }

    if (stringValue.length > maxLength) {
      errors.push(`${fieldName} must be at most ${maxLength} characters long`);
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Validate date format
   */
  public static validateDateFormat(value: any, fieldName: string): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (value === undefined || value === null) {
      errors.push(`${fieldName} is required`);
      return { isValid: false, errors, warnings };
    }

    const date = new Date(value);
    if (isNaN(date.getTime())) {
      errors.push(`${fieldName} must be a valid date`);
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Validate array structure
   */
  public static validateArray(
    array: any,
    minLength: number,
    maxLength: number,
    fieldName: string
  ): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!Array.isArray(array)) {
      errors.push(`${fieldName} must be an array`);
      return { isValid: false, errors, warnings };
    }

    if (array.length < minLength) {
      errors.push(`${fieldName} must have at least ${minLength} items`);
    }

    if (array.length > maxLength) {
      errors.push(`${fieldName} must have at most ${maxLength} items`);
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Validate object structure
   */
  public static validateObject(
    obj: any,
    requiredFields: string[],
    fieldName: string
  ): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!obj || typeof obj !== 'object') {
      errors.push(`${fieldName} must be an object`);
      return { isValid: false, errors, warnings };
    }

    for (const field of requiredFields) {
      if (!(field in obj)) {
        errors.push(`${fieldName} must have field: ${field}`);
      }
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Combine multiple validation results
   */
  public static combineResults(...results: ValidationResult[]): ValidationResult {
    const allErrors: string[] = [];
    const allWarnings: string[] = [];

    for (const result of results) {
      allErrors.push(...result.errors);
      allWarnings.push(...result.warnings);
    }

    return {
      isValid: allErrors.length === 0,
      errors: allErrors,
      warnings: allWarnings
    };
  }
}