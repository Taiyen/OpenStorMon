import { Table, ITableColumn } from '@xormon/service/menu/menu/Table';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { TABLE_STYLE_CLASS, BOX_TYPE, TEXT_STYLE_CLASS } from '@const/pageResponse.constants';
import { TextBox } from '@dto/pageResponse.dto';
import { vendorsTape } from '@const/vendors.constants';
import { DateUtil } from '@common/util/DateUtil';
import { Color } from '@const/color.constants';

/**
 * Centralized helper for tape library configuration pages
 * Contains common utility methods used across all tape library implementations
 */
export class TapeLibraryConfigurationHelper {

  // === DATA VALIDATION AND SAFETY METHODS ===

  /**
   * Get safe value with fallback to "N/A"
   */
  static getSafeValue(value: any): string {
    if (value === null || value === undefined || value === '') {
      return 'N/A';
    }
    return String(value);
  }

  /**
   * Map hostcfg device key to human-readable vendor label (e.g. HPE__HPEESLG3).
   */
  static getTapeDeviceTypeLabel(deviceKey: string): string {
    if (!deviceKey || typeof deviceKey !== 'string') {
      return 'Unknown';
    }

    const parts = deviceKey.split('__');
    if (parts.length !== 2) {
      return deviceKey;
    }

    const [vendorKey, deviceModel] = parts;
    const vendor = vendorsTape[vendorKey];
    if (!vendor) {
      return deviceKey;
    }

    const device = vendor.devices[deviceModel];
    if (!device) {
      return `${vendor.label} ${deviceModel}`;
    }

    return `${vendor.label} ${device.label}`;
  }

  /**
   * Validate configuration data structure
   */
  static validateConfigData(configData: any, requiredFields: string[]): boolean {
    if (!configData) return false;

    for (const field of requiredFields) {
      if (!(field in configData)) {
        //console.warn(`Missing required field: ${field}`);
        return false;
      }
    }

    return true;
  }

  // === DATE AND TIME UTILITIES ===

  /**
   * Convert date string to timestamp
   */
  static dateToTimestamp(date: string | undefined): number | null {
    if (!date) return null;
    try {
      return new Date(date).getTime() / 1000;
    } catch (error) {
      return null;
    }
  }

  /**
   * Format timestamp-like values for display, or N/A when invalid.
   */
  static formatTimestampDisplay(value: any): string {
    if (value === null || value === undefined || value === '') {
      return 'N/A';
    }

    const unixSeconds = this.toUnixSeconds(value);
    if (unixSeconds == null) {
      return 'N/A';
    }

    return DateUtil.getDateISO(unixSeconds * 1000);
  }

  private static toUnixSeconds(value: any): number | null {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      return value > 1e12 ? Math.floor(value / 1000) : Math.floor(value);
    }

    const numeric = Number(value);
    if (Number.isFinite(numeric) && numeric > 0) {
      return numeric > 1e12 ? Math.floor(numeric / 1000) : Math.floor(numeric);
    }

    const parsed = this.dateToTimestamp(String(value));
    if (parsed == null || !Number.isFinite(parsed) || parsed <= 0) {
      return null;
    }

    return Math.floor(parsed);
  }

  // === GENERIC PARSERS ===

  /**
   * Parse number from various input types. Returns defaultValue if not finite.
   */
  static parseNumber(value: any, defaultValue?: number): number | undefined {
    if (value === null || value === undefined || value === '') return defaultValue;
    const n = Number(value);
    return Number.isFinite(n) ? n : defaultValue;
  }

  /**
   * Parse boolean from string/boolean representations. Returns undefined if unknown.
   */
  static parseBoolean(value: any): boolean | undefined {
    if (typeof value === 'boolean') return value;
    if (value === null || value === undefined) return undefined;
    const v = String(value).toLowerCase();
    if (v === 'true' || v === '1' || v === 'yes' || v === 'enabled') return true;
    if (v === 'false' || v === '0' || v === 'no' || v === 'disabled') return false;
    return undefined;
  }

  // === BOOLEAN CONVERSION UTILITIES ===

  /**
   * Convert boolean values to enabled/disabled
   */
  static booleanToEnabledDisabled(value: any): string {
    if (value === 'enabled' || value === 'disabled') {
      return value;
    }
    if (typeof value === 'boolean') {
      return value ? 'enabled' : 'disabled';
    }
    return this.getSafeValue(value);
  }

  /**
   * Convert boolean to Yes/No string
   */
  static booleanToYesNo(value: boolean | undefined): string {
    if (value === undefined) return 'N/A';
    return value ? 'Yes' : 'No';
  }

  /**
 * Format percentage values - returns null for null/undefined, otherwise formatted number
 */
  static formatPercentageValue(value: number | null | undefined): number | null {
    if (value === null || value === undefined || isNaN(value)) {
      return null;
    }
    return Number(value.toFixed(2));
  }

  // === MATHEMATICAL AND CALCULATION UTILITIES ===

  /**
   * Calculate percentage safely
   */
  static calculatePercentage(used: number, total: number): number {
    if (!total || total === 0) return 0;
    return Math.round((used / total) * 100 * 100) / 100; // Round to 2 decimal places
  }

  // === STATUS AND HEALTH MAPPING ===

  /**
   * Map status values to health classes
   */
  static mapStatusToHealthClass(status: string): string {
    if (!status) return 'unknown';

    const normalizedStatus = status.toLowerCase();
    switch (normalizedStatus) {
      case 'online':
      case 'enabled':
      case 'normal':
      case 'ok':
        return 'ok';
      case 'warning':
        return 'warning';
      case 'error':
      case 'offline':
        return 'error';
      case 'critical':
        return 'critical';
      default:
        return 'unknown';
    }
  }

  /**
   * Get capacity status based on utilization percentage
   */
  static getCapacityStatus(utilization: number): string {
    if (utilization < 70) return 'ok';
    if (utilization < 85) return 'warning';
    if (utilization < 95) return 'error';
    return 'critical';
  }

  // === COLOR CODING UTILITIES ===

  /**
   * Get background color for utilization percentage
   */
  static getUtilizationColor(utilization: number | null): string | undefined {
    if (utilization === null || utilization === undefined) {
      return undefined;
    }

    // Color coding based on utilization percentage
    if (utilization < 50) {
      return Color.tape.utilization.low; // Light green - low utilization
    } else if (utilization < 80) {
      return Color.tape.utilization.medium; // Light yellow - medium utilization
    } else if (utilization < 95) {
      return Color.tape.utilization.high; // Light red - high utilization
    } else {
      return Color.tape.utilization.critical; // Dark red - critical utilization
    }
  }

  /**
   * Get color for percentage values (performance metrics)
   */
  static getPercentageColor(percentage: number): string | undefined {
    if (percentage >= 90) return Color.tape.performance.excellent; // Light green - excellent
    if (percentage >= 75) return Color.tape.performance.good; // Light yellow - good
    if (percentage >= 60) return Color.tape.performance.fair; // Light orange - fair
    if (percentage >= 40) return Color.tape.performance.poor; // Light red - poor
    return Color.tape.performance.critical; // Red - critical
  }

  /**
   * Get color for state values
   */
  static getStateColor(state: string): string | undefined {
    const stateColors = {
      'ok': Color.tape.state.ok,
      'good': Color.tape.state.good,
      'online': Color.tape.state.online,
      'ready': Color.tape.state.ready,
      'normal': Color.tape.state.normal,
      'warning': Color.tape.state.warning,
      'degraded': Color.tape.state.degraded,
      'error': Color.tape.state.error,
      'critical': Color.tape.state.critical,
      'offline': Color.tape.state.offline,
      'failed': Color.tape.state.failed,
      'unknown': Color.tape.state.unknown
    };

    return stateColors[state.toLowerCase()] || stateColors['unknown'];
  }

  /**
   * Get color for severity levels
   */
  static getSeverityColor(severity: string | undefined | null): string | undefined {
    // Handle undefined, null, or empty severity
    if (!severity || typeof severity !== 'string') {
      return Color.tape.severity.info; // Default to info color
    }

    const severityColors = {
      'info': Color.tape.severity.info,
      'ok': Color.tape.severity.ok,
      'warning': Color.tape.severity.warning,
      'minor': Color.tape.severity.minor,
      'major': Color.tape.severity.major,
      'critical': Color.tape.severity.critical,
      'fatal': Color.tape.severity.fatal,
      'error': Color.tape.severity.error, // Add error as alias for critical
      'inactivewarning': Color.tape.severity.inactivewarning, // Add TS4300 specific severity
      'configuration': Color.tape.severity.configuration // Add TS4300 specific severity
    };

    return severityColors[severity.toLowerCase()] || severityColors['info'];
  }

  // === FORMATTING UTILITIES ===
  /**
 * Format compression ratio for display
 * @param value Compression ratio (already calculated as dataWrittenByHost / dataWrittenToCartridge)
 * @returns Formatted compression ratio string (e.g., "10.9:1") or empty string if no valid data
 */
  static formatCompressionRatio = (value: number | undefined | null): string => {
    // If no value or invalid value, return empty string instead of showing anything
    if (value === null || value === undefined || value === 0 || isNaN(value)) {
      return '';
    }

    // Value is already the compression ratio (e.g., 10.95 means 10.95:1)
    return `${value.toFixed(1)}:1`;
  };

  /**
   * Format component name for display
   */
  static formatComponentName(component: string): string {
    // Convert camelCase or snake_case to Title Case
    return component
      .replace(/([A-Z])/g, ' $1') // Insert space before capital letters
      .replace(/_/g, ' ') // Replace underscores with spaces
      .toLowerCase()
      .replace(/\b\w/g, l => l.toUpperCase()) // Capitalize first letter of each word
      .trim();
  }

  /**
   * Format bytes to human readable format
   */
  static formatBytes(bytes: number, decimals: number = 2): string {
    if (bytes === 0) return '0 Bytes';

    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];

    const i = Math.floor(Math.log(bytes) / Math.log(k));

    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
  }

  /**
   * Convert bytes to gigabytes with specified precision
   * @param bytes Number of bytes
   * @param precision Number of decimal places
   * @returns Number of GB
   */
  static bytesToGB(bytes: number, precision: number = 2): number {
    return parseFloat((bytes / (1024 * 1024 * 1024)).toFixed(precision));
  }
  /**
   * Format TB to readable format
   */
  static formatTB(tb: number, decimals: number = 1): string {
    if (tb === 0) return '0 TB';
    if (tb < 1) return `${(tb * 1024).toFixed(decimals)} GB`;
    if (tb < 1024) return `${tb.toFixed(decimals)} TB`;
    return `${(tb / 1024).toFixed(decimals)} PB`;
  }

  // === TABLE CREATION UTILITIES ===

  /**
   * Create a basic configuration table with common columns
   */
  static createBasicConfigurationTable(): Table {
    const table = new Table();
    table
      .addHeader({ value: 'Property', property: 'property', trim: true })
      .addHeader({ value: 'Value', property: 'value', trim: true })
      .addHeader({ value: 'Status', property: 'status', styleClass: TABLE_STYLE_CLASS.healthStatus, trim: true });
    return table;
  }

  /**
   * Create a capacity configuration table with common columns
   */
  static createCapacityTable(): Table {
    const table = new Table();
    table
      .addHeader({ value: 'Capacity Type', property: 'capacityType', trim: true })
      .addHeader({ value: 'Total Count', property: 'totalCount', number: true, trim: true })
      .addHeader({ value: 'Used Count', property: 'usedCount', number: true, trim: true })
      .addHeader({ value: 'Utilization %', property: 'utilization', number: true, unit: UNIT.percent, trim: true })
      .addHeader({ value: 'Status', property: 'status', styleClass: TABLE_STYLE_CLASS.healthStatus, trim: true });
    return table;
  }

  // === ERROR HANDLING UTILITIES ===

  /**
   * Create error tab for configuration pages
   */
  static createErrorTab(error: any): any {
    return {
      title: 'Error',
      content: [{
        type: BOX_TYPE.TextBox,
        text: `Error loading configuration: ${error?.message || error}`,
        styleClass: TEXT_STYLE_CLASS.h3
      } as TextBox]
    };
  }

  /**
   * Create no data available tab
   */
  static createNoDataTab(message: string = 'No configuration data available'): any {
    return {
      title: 'Configuration',
      content: [{
        type: BOX_TYPE.TextBox,
        text: message,
        styleClass: TEXT_STYLE_CLASS.h3
      } as TextBox]
    };
  }

  // === IBM TS4500 SPECIFIC UTILITIES ===

  /**
   * Get IBM TS4500 specific colors for drive states
   */
  static getDriveStateColor(state: string): string {
    const stateColors = {
      'null': Color.tape.status.null,     // Gray - drive not online
      'empty': Color.tape.status.empty,    // Light gray - no cartridge
      'loading': Color.tape.status.loading,  // Orange - loading cartridge
      'ready': Color.tape.status.ready,    // Green - ready for operations
      'unloading': Color.tape.status.unloading, // Purple - unloading cartridge
      'unloaded': Color.tape.status.ejected  // Blue - cartridge ejected
    };

    return stateColors[state.toLowerCase()] || stateColors['null'];
  }

  /**
   * Get IBM TS4500 specific colors for door states
   */
  static getDoorStateColor(state: string): string | undefined {
    const doorStateColors = {
      'closed': Color.tape.door.closed,    // Light green - closed
      'open': Color.tape.door.open,      // Light yellow - open
      'locked': Color.tape.door.locked,    // Light green - locked
      'unlocked': Color.tape.door.unlocked,  // Light yellow - unlocked
      'error': Color.tape.door.error,     // Light red - error
      'unknown': Color.tape.door.unknown    // Light gray - unknown
    };

    return doorStateColors[state.toLowerCase()] || doorStateColors['unknown'];
  }

  /**
   * Get performance level description
   */
  static getPerformanceLevelDescription(level: string): string {
    const descriptions = {
      'high': 'High performance mode - maximum speed',
      'normal': 'Normal performance mode - balanced speed and reliability',
      'low': 'Low performance mode - emphasis on reliability',
      'auto': 'Automatic performance adjustment based on conditions'
    };

    return descriptions[level.toLowerCase()] || 'Unknown performance level';
  }

  /**
   * Calculate gripper balance metrics
   */
  static calculateGripperBalance(gripper1: number, gripper2: number): {
    gripper1Percentage: number;
    gripper2Percentage: number;
    imbalancePercentage: number;
    isBalanced: boolean;
  } {
    const total = gripper1 + gripper2;

    if (total === 0) {
      return {
        gripper1Percentage: 0,
        gripper2Percentage: 0,
        imbalancePercentage: 0,
        isBalanced: true
      };
    }

    const gripper1Percentage = (gripper1 / total) * 100;
    const gripper2Percentage = (gripper2 / total) * 100;
    const imbalancePercentage = Math.abs(gripper1Percentage - gripper2Percentage);

    return {
      gripper1Percentage: Math.round(gripper1Percentage * 100) / 100,
      gripper2Percentage: Math.round(gripper2Percentage * 100) / 100,
      imbalancePercentage: Math.round(imbalancePercentage * 100) / 100,
      isBalanced: imbalancePercentage <= 10 // Consider balanced if within 10%
    };
  }

  /**
   * Get color for gripper balance percentage
   */
  static getGripperBalanceColor(percentage: number): string | undefined {
    // Optimal balance is around 50%
    const deviation = Math.abs(percentage - 50);

    if (deviation <= 10) return Color.tape.gripper.balance.balanced; // Light green - balanced
    if (deviation <= 20) return Color.tape.gripper.balance.slightlyImbalanced; // Light yellow - slightly imbalanced
    if (deviation <= 30) return Color.tape.gripper.balance.imbalanced; // Light orange - imbalanced
    return Color.tape.gripper.balance.highlyImbalanced; // Light red - highly imbalanced
  }

  /**
   * Get color for imbalance percentage
   */
  static getImbalanceColor(imbalance: number): string | undefined {
    if (imbalance <= 10) return Color.tape.gripper.imbalancePercentage.low; // Light green - low imbalance
    if (imbalance <= 20) return Color.tape.gripper.imbalancePercentage.medium; // Light yellow - moderate imbalance
    if (imbalance <= 40) return Color.tape.gripper.imbalancePercentage.high; // Light orange - high imbalance
    return Color.tape.gripper.imbalancePercentage.veryHigh; // Light red - very high imbalance
  }

  // === LOGICAL LIBRARY SPECIFIC UTILITIES ===

  /**
   * Format logical library name for display
   */
  static formatLogicalLibraryName(name: string): string {
    if (!name) return 'Unknown Library';
    // Remove underscores and capitalize properly
    return name.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
  }

  /**
   * Get utilization status description based on percentage
   */
  static getUtilizationStatus(utilization: number): string {
    if (utilization < 30) return 'Low - Excellent availability';
    if (utilization < 60) return 'Moderate - Good availability';
    if (utilization < 80) return 'High - Consider monitoring';
    if (utilization < 95) return 'Very High - Attention required';
    return 'Critical - Immediate action needed';
  }

  /**
   * Calculate total resources across multiple logical libraries
   */
  static calculateTotalResources(libraries: any[]): {
    totalDrives: number;
    totalSlots: number;
    totalCartridges: number;
    totalIOSlots: number;
    averageUtilization: number;
  } {
    if (!libraries || libraries.length === 0) {
      return { totalDrives: 0, totalSlots: 0, totalCartridges: 0, totalIOSlots: 0, averageUtilization: 0 };
    }

    let totalDrives = 0;
    let totalSlots = 0;
    let totalCartridges = 0;
    let totalIOSlots = 0;
    let totalUtilization = 0;
    let validUtilizations = 0;

    libraries.forEach(library => {
      // Flattened schema (TS4500 logical libraries)
      totalDrives += library.assignedDrives || 0;
      totalSlots += library.virtualSlots || 0;
      totalCartridges += library.assignedCartridges || 0;
      totalIOSlots += library.virtualIOSlots || 0;

      const utilization = library.capacityUtilization;
      if (utilization !== null && utilization !== undefined) {
        totalUtilization += utilization;
        validUtilizations++;
      }
    });

    const averageUtilization = validUtilizations > 0 ? Math.round((totalUtilization / validUtilizations) * 100) / 100 : 0;

    return {
      totalDrives,
      totalSlots,
      totalCartridges,
      totalIOSlots,
      averageUtilization
    };
  }

  /**
   * Validate logical library configuration completeness
   */
  static validateLogicalLibraryConfiguration(library: any): {
    isValid: boolean;
    missingFields: string[];
    warnings: string[];
  } {
    const missingFields: string[] = [];
    const warnings: string[] = [];

    // Check required fields
    if (!library.name) missingFields.push('name');
    if (!library.mediaType) missingFields.push('mediaType');
    if (!library.driveConfiguration) missingFields.push('driveConfiguration');
    if (!library.virtualSlotConfiguration) missingFields.push('virtualSlotConfiguration');
    if (!library.cartridgeAssignment) missingFields.push('cartridgeAssignment');

    // Check for potential issues
    if (library.driveConfiguration?.assignedDrives === 0) {
      warnings.push('No drives assigned - library may not be operational');
    }

    if (library.capacityAnalysis?.capacityUtilization > 90) {
      warnings.push('High capacity utilization - consider expansion');
    }

    if (!library.encryptionConfiguration?.encryptionEnabled) {
      warnings.push('Encryption not enabled - security risk');
    }

    return {
      isValid: missingFields.length === 0,
      missingFields,
      warnings
    };
  }

  /**
   * Format media compatibility list for display
   */
  static formatMediaCompatibility(compatibility: string[]): string {
    if (!compatibility || compatibility.length === 0) return 'No compatibility information';

    // Group by LTO generations
    const ltoVersions = compatibility.filter(item => item.toLowerCase().includes('lto'));
    const others = compatibility.filter(item => !item.toLowerCase().includes('lto'));

    let result = '';
    if (ltoVersions.length > 0) {
      result += `LTO: ${ltoVersions.join(', ')}`;
    }
    if (others.length > 0) {
      if (result) result += '; ';
      result += `Other: ${others.join(', ')}`;
    }

    return result || compatibility.join(', ');
  }

  /**
   * Get capacity status with detailed message
   */
  static getDetailedCapacityStatus(analysis: any): {
    status: string;
    message: string;
    recommendation: string;
  } {
    if (!analysis) {
      return {
        status: 'Unknown',
        message: 'No capacity analysis available',
        recommendation: 'Review capacity configuration'
      };
    }

    const utilization = analysis.capacityUtilization || 0;

    if (utilization < 30) {
      return {
        status: 'Excellent',
        message: 'Low utilization - abundant capacity available',
        recommendation: 'Monitor usage trends'
      };
    } else if (utilization < 60) {
      return {
        status: 'Good',
        message: 'Moderate utilization - healthy capacity usage',
        recommendation: 'Continue monitoring'
      };
    } else if (utilization < 80) {
      return {
        status: 'Warning',
        message: 'High utilization - approaching capacity limits',
        recommendation: 'Plan capacity expansion'
      };
    } else if (utilization < 95) {
      return {
        status: 'Critical',
        message: 'Very high utilization - capacity constraints likely',
        recommendation: 'Immediate capacity expansion required'
      };
    } else {
      return {
        status: 'Emergency',
        message: 'Critical utilization - system at capacity limit',
        recommendation: 'Urgent capacity expansion needed'
      };
    }
  }

  /**
   * Format resource allocation summary
   */
  static formatResourceAllocation(allocation: any): string {
    if (!allocation) return 'No allocation information';

    const parts: string[] = [];
    if (allocation.driveAllocation) parts.push(allocation.driveAllocation);
    if (allocation.slotAllocation) parts.push(allocation.slotAllocation);
    if (allocation.ioSlotAllocation) parts.push(allocation.ioSlotAllocation);
    if (allocation.cartridgeAllocation) parts.push(allocation.cartridgeAllocation);

    return parts.join(' | ');
  }

  /**
   * Parse a generic data map from property value (supports nested 'data' key, direct object, and legacy format)
   * @param properties - property map from repository (property_name: property_value)
   * @returns array of parsed objects with _sourceKey
   */
  static parseGenericDataMap(properties: Record<string, string>): any[] {
    const result: any[] = [];

    for (const [key, value] of Object.entries(properties)) {
      try {
        let parsedData;
        if (typeof value === 'string') {
          try {
            parsedData = JSON.parse(value);
          } catch (parseError) {
            console.error(`Error parsing JSON for key ${key}:`, parseError);
            continue;
          }
        } else {
          parsedData = value;
        }

        // 1. Nested 'data' key
        if (parsedData && parsedData.data && typeof parsedData.data === 'object') {
          for (const [itemKey, item] of Object.entries(parsedData.data)) {
            result.push({ id: itemKey, ...(item as object), _sourceKey: itemKey });
          }
        }
        // 2. Direct object (no 'data' key)
        else if (parsedData && typeof parsedData === 'object' && key === 'data') {
          for (const [itemKey, item] of Object.entries(parsedData)) {
            result.push({ id: itemKey, ...(item as object), _sourceKey: itemKey });
          }
        }
        // 3. Legacy/other format
        else {
          result.push({ ...(parsedData as object), _sourceKey: key });
        }
      } catch (error) {
        console.error(`[parseGenericDataMap] Error parsing data for key ${key}:`, error);
      }
    }

    return result;
  }


}