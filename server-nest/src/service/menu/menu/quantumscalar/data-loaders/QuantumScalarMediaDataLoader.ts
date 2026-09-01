/**
 * QuantumScalar Media Data Loader
 * Unified loader for all cartridge types: Data, Cleaning, FUP, Diagnostic, Unassigned
 * Uses property-based data storage similar to other tape libraries (TS4300, TS4500)
 * Generates data compatible with Tape.ts configuration for quantumscalar.media
 */

import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

/**
 * Data loader for Quantum Scalar cartridge configuration pages
 * Follows the same pattern as TS4300CartridgeDataLoader but supports all cartridge types
 * Maps data to match Tape.ts configuration keys for proper view generation
 */
export class QuantumScalarMediaDataLoader {
  private repository: TapeLibraryRepository;
  private hwType = HwTypeKey.QUANTUMSCALAR;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  /**
   * Load cartridges data by type from properties (similar to AbstractCartridgesConfigurationPage)
   * @param parentDeviceId Parent device UUID
   * @param cartridgeType Type of cartridge (data, cleaning, fup, diagnostic, unassigned)
   */
  async loadCartridgesByType(parentDeviceId: string, cartridgeType: string): Promise<any[]> {
    try {
      const propertyName = `${cartridgeType}_cartridges_${parentDeviceId}_id`;
      let properties = await this.repository.getPropertiesForItem(propertyName);

      if (typeof properties === 'string') {
        try {
          properties = JSON.parse(properties);
        } catch (error) {
          console.error(`[QuantumScalarMediaDataLoader] Error parsing properties:`, error);
          return [];
        }
      }


      if (properties && typeof properties === 'object') {
        const cartridgesArray = Object.entries(properties);

        const mappedCartridges = cartridgesArray
          .map(([key, cartridgeData]: [string, any]) => {
            // Parse cartridge data if it's a string
            let cartridge;
            if (typeof cartridgeData === 'string') {
              try {
                cartridge = JSON.parse(cartridgeData);
              } catch (error) {
                console.error(`[QuantumScalarMediaDataLoader] Error parsing cartridge data for key ${key}:`, error);
                return null;
              }
            } else {
              cartridge = cartridgeData;
            }

            return this.mapCartridgeData(cartridge, cartridgeType);
          })
          .filter(cartridge => cartridge !== null);
        return mappedCartridges;
      }


      return [];
    } catch (error) {
      console.error(`[QuantumScalarMediaDataLoader] Error loading ${cartridgeType} cartridges:`, error);
      return [];
    }
  }

  /**
   * Load UNASSIGNED cartridges using group structure (same as other cartridge types)
   */
  async loadUnassignedFlat(parentDeviceId: string): Promise<any[]> {
    // Use same approach as other cartridge types - load from group properties
    return await this.loadCartridgesByType(parentDeviceId, 'unassigned');
  }

  /**
   * Map cartridge data from properties structure to match Tape.ts configuration
   * Maps to keys defined in quantumscalar.media.configuration
   */
  private mapCartridgeData(cartridge: any, cartridgeType: string): any {
    const get = (k: string) => cartridge[k];
    const getNestedValue = (obj: any, path: string): any => {
      return path.split('.').reduce((current, key) => {
        return current && current[key] !== undefined ? current[key] : null;
      }, obj);
    };
    const toNumber = (v?: string) => Helper.parseNumber(v);
    const toBool = (v?: string) => Helper.parseBoolean(v);

    return {
      itemId: cartridge.itemId || `${cartridgeType}_${cartridge.barcode}`,

      // Basic identification - matching Tape.ts configuration keys
      barcode: get('barcode') || getNestedValue(cartridge, 'physicalConfig.barcode'),
      mediaType: toNumber(get('mediaType') || get('generation')),
      mediaTypeText: get('mediaTypeText') || this.getMediaTypeText(get('mediaType')),
      cartridgeType: toNumber(get('cartridgeType')) || this.getCartridgeTypeNumber(cartridgeType),
      cartridgeTypeText: get('cartridgeTypeText') || this.getCartridgeTypeText(cartridgeType),
      currentOwner: get('currentOwner') || getNestedValue(cartridge, 'assignmentConfig.logicalLibrary') || 'Unassigned',
      previousOwner: get('previousOwner'),
      encryption: get('encryption') || getNestedValue(cartridge, 'securityConfig.encryption') || 'Unknown',
      encryptionText: get('encryptionText') || get('encryption') || 'Unknown',

      // Coordinate information (flattened) - Figure 29
      coordinate_frame: toNumber(getNestedValue(cartridge, 'physicalConfig.coordinate.frame')),
      coordinate_rack: toNumber(getNestedValue(cartridge, 'physicalConfig.coordinate.rack')),
      coordinate_section: toNumber(getNestedValue(cartridge, 'physicalConfig.coordinate.section')),
      coordinate_column: toNumber(getNestedValue(cartridge, 'physicalConfig.coordinate.column')),
      coordinate_row: toNumber(getNestedValue(cartridge, 'physicalConfig.coordinate.row')),
      coordinate_type: toNumber(getNestedValue(cartridge, 'physicalConfig.coordinate.type')),
      location: get('location') || getNestedValue(cartridge, 'physicalConfig.location'),

      // Additional properties from Figure 138 - matching Tape.ts keys
      shared: toBool(get('shared')),
      ieStatus: toNumber(get('ieStatus')),
      ieStatusText: get('ieStatusText'),
      elementAddress: toNumber(get('elementAddress') || getNestedValue(cartridge, 'physicalConfig.elementAddress')),
      accessible: toBool(get('accessible') || getNestedValue(cartridge, 'physicalConfig.accessible')),
      isWorm: toBool(get('isWorm') || getNestedValue(cartridge, 'securityConfig.isWorm')),
      accessStatus: toNumber(get('accessStatus')),
      accessStatusText: get('accessStatusText'),

      // Computed fields for UI and compatibility - matching Tape.ts boolean keys
      isDataCartridge: cartridgeType === 'data' || toBool(get('isDataCartridge')),
      isCleaningCartridge: cartridgeType === 'cleaning' || toBool(get('isCleaningCartridge')),
      isFUPCartridge: cartridgeType === 'fup' || toBool(get('isFUPCartridge')),
      isDiagnosticCartridge: cartridgeType === 'diagnostic' || toBool(get('isDiagnosticCartridge')),
      isUnassignedCartridge: cartridgeType === 'unassigned' || (!get('currentOwner') || get('currentOwner') === 'N/A' || get('currentOwner') === ''),
      isEncrypted: toBool(get('isEncrypted')) || (get('encryption') === 'Encrypted'),
      isNotEncrypted: toBool(get('isNotEncrypted')) || (get('encryption') === 'Not Encrypted'),
      isShared: toBool(get('isShared')),
      isSystemPartition: toBool(get('isSystemPartition')),
      isAccessible: toBool(get('accessible')),
      isWormMedia: toBool(get('isWorm')),

      // Access status classification - matching Tape.ts keys
      isAccessibleStatus: toBool(get('isAccessibleStatus')),
      isLoadedInUnavailableDrive: toBool(get('isLoadedInUnavailableDrive')),
      isLoadedInUnavailableRobot: toBool(get('isLoadedInUnavailableRobot')),
      isEjected: toBool(get('isEjected')),
      isSequestered: toBool(get('isSequestered')),
      isLogicallyBlocked: toBool(get('isLogicallyBlocked')),
      isVariedOff: toBool(get('isVariedOff')),
      isDefectiveElement: toBool(get('isDefectiveElement')),

      // LTO generation classification - matching Tape.ts keys
      isLTO1: toBool(get('isLTO1')) || (get('mediaType') === '2'),
      isLTO2: toBool(get('isLTO2')) || (get('mediaType') === '3'),
      isLTO3: toBool(get('isLTO3')) || (get('mediaType') === '4'),
      isLTO4: toBool(get('isLTO4')) || (get('mediaType') === '5'),
      isLTO5: toBool(get('isLTO5')) || (get('mediaType') === '6'),
      isLTO6: toBool(get('isLTO6')) || (get('mediaType') === '7'),
      isLTO7: toBool(get('isLTO7')) || (get('mediaType') === '8'),
      isLTO8: toBool(get('isLTO8')) || (get('mediaType') === '9'),
      isLTO9: toBool(get('isLTO9')) || (get('mediaType') === '10'),
      isCleaningMedia: toBool(get('isCleaningMedia')) || (get('mediaType') === '20'),

      // Legacy compatibility fields - matching Tape.ts keys
      id: get('id') || cartridge.itemId,
      mediaId: get('mediaId') || get('barcode'),
      type: get('type') || cartridgeType,
      status: get('status') || 'Active',

      // Summary and operational status - matching Tape.ts keys
      operational: toBool(get('operational')) || true,
      summary: get('summary') || `${cartridgeType} cartridge`,

      // Timestamp - matching Tape.ts key
      timestamp: Helper.dateToTimestamp(get('timestamp'))
    };
  }


  /**
   * Find parent device ID from itemId or parents (similar to AbstractCartridgesConfigurationPage)
   */
  async findParentDeviceId(itemId: string): Promise<string | null> {
    try {
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

      // First check if itemId is already a valid UUID
      if (uuidRegex.test(itemId)) {
        return itemId;
      }

      // If not, search among parents
      const parents = await this.repository.getParents(itemId);

      for (let parent of parents) {
        let clean = parent.replace(/^(logicallibraries_|library_)/, '').replace(/_id$/, '');
        if (uuidRegex.test(clean)) {
          return clean;
        }
      }


      return null;
    } catch (error) {
      console.error(`[QuantumScalarMediaDataLoader] Error finding parent device ID:`, error);
      return null;
    }
  }

  /**
   * Helper method to get media type text from number
   */
  private getMediaTypeText(mediaType?: string): string {
    const typeMap: Record<string, string> = {
      '2': 'LTO1',
      '3': 'LTO2',
      '4': 'LTO3',
      '5': 'LTO4',
      '6': 'LTO5',
      '7': 'LTO6',
      '8': 'LTO7',
      '9': 'LTO8',
      '10': 'LTO9',
      '20': 'Cleaning'
    };
    return typeMap[mediaType || ''] || 'Unknown';
  }

  /**
   * Helper method to get cartridge type number from string
   */
  private getCartridgeTypeNumber(cartridgeType: string): number {
    const typeMap: Record<string, number> = {
      'data': 0,
      'cleaning': 1,
      'fup': 2,
      'diagnostic': 3,
      'unassigned': 4
    };
    return typeMap[cartridgeType] || 0;
  }

  /**
   * Helper method to get cartridge type text from string
   */
  private getCartridgeTypeText(cartridgeType: string): string {
    const typeMap: Record<string, string> = {
      'data': 'Data Cartridge',
      'cleaning': 'Cleaning Cartridge',
      'fup': 'FUP Cartridge',
      'diagnostic': 'Diagnostic Cartridge',
      'unassigned': 'Unassigned'
    };
    return typeMap[cartridgeType] || 'Unknown';
  }

  /**
 * Load configuration data for specific cartridge type or all types
 * Main API method for QuantumScalarCartridgesconfigurationPage
 * Uses property-based storage similar to other tape libraries
 */
  async loadConfigurationData(itemId: string, cartridgeTypeFilter?: 'data' | 'cleaning' | 'fup' | 'diagnostic' | 'unassigned'): Promise<any> {
    try {
      const parentDeviceId = await this.findParentDeviceId(itemId);
      if (!parentDeviceId) {
        console.error(`[QuantumScalarMediaDataLoader] No parent device ID found for itemId: ${itemId}`);
        return {
          media: [],
          summary: this.getEmptySummary()
        };
      }

      let media: any[] = [];

      if (cartridgeTypeFilter === 'unassigned') {
        // Special handling for unassigned cartridges (flat structure)
        media = await this.loadUnassignedFlat(parentDeviceId);
      } else if (cartridgeTypeFilter) {
        // Load specific cartridge type from properties
        media = await this.loadCartridgesByType(parentDeviceId, cartridgeTypeFilter);
      } else {
        // Load all cartridge types
        const dataCartridges = await this.loadCartridgesByType(parentDeviceId, 'data');
        const cleaningCartridges = await this.loadCartridgesByType(parentDeviceId, 'cleaning');
        const fupCartridges = await this.loadCartridgesByType(parentDeviceId, 'fup');
        const diagnosticCartridges = await this.loadCartridgesByType(parentDeviceId, 'diagnostic');
        const unassignedCartridges = await this.loadUnassignedFlat(parentDeviceId);

        media = [...dataCartridges, ...cleaningCartridges, ...fupCartridges, ...diagnosticCartridges, ...unassignedCartridges];
      }

      // Generate summary statistics
      const summary = this.generateSummary(media);

      return {
        media,
        summary
      };
    } catch (error) {
      console.error(`[QuantumScalarMediaDataLoader] Error loading configuration data:`, error);
      return {
        media: [],
        summary: this.getEmptySummary()
      };
    }
  }



  /**
   * Generate summary statistics for cartridges
   */
  private generateSummary(media: any[]): any {
    const summary = {
      total: media.length,

      // By cartridge type
      dataCartridges: 0,
      cleaningCartridges: 0,
      fupCartridges: 0,
      diagnosticCartridges: 0,
      unassignedCartridges: 0,

      // By LTO generation
      lto1: 0, lto2: 0, lto3: 0, lto4: 0, lto5: 0,
      lto6: 0, lto7: 0, lto8: 0, lto9: 0, cleaningMedia: 0,

      // By encryption status
      encrypted: 0,
      notEncrypted: 0,
      encryptionUnknown: 0,

      // By operational status
      operational: 0,
      accessible: 0,
      wormMedia: 0,
      shared: 0,
      systemPartition: 0,

      // By access status
      accessibleStatus: 0,
      loadedInUnavailableDrive: 0,
      loadedInUnavailableRobot: 0,
      ejected: 0,
      sequestered: 0,
      logicallyBlocked: 0,
      variedOff: 0,
      defectiveElement: 0,

      // By owner
      assigned: 0,
      unassigned: 0
    };

    media.forEach(cartridge => {
      // Cartridge type counts
      if (cartridge.isDataCartridge) summary.dataCartridges++;
      if (cartridge.isCleaningCartridge) summary.cleaningCartridges++;
      if (cartridge.isFUPCartridge) summary.fupCartridges++;
      if (cartridge.isDiagnosticCartridge) summary.diagnosticCartridges++;
      if (cartridge.isUnassignedCartridge) summary.unassignedCartridges++;

      // LTO generation counts
      if (cartridge.isLTO1) summary.lto1++;
      if (cartridge.isLTO2) summary.lto2++;
      if (cartridge.isLTO3) summary.lto3++;
      if (cartridge.isLTO4) summary.lto4++;
      if (cartridge.isLTO5) summary.lto5++;
      if (cartridge.isLTO6) summary.lto6++;
      if (cartridge.isLTO7) summary.lto7++;
      if (cartridge.isLTO8) summary.lto8++;
      if (cartridge.isLTO9) summary.lto9++;
      if (cartridge.isCleaningMedia) summary.cleaningMedia++;

      // Encryption counts
      if (cartridge.isEncrypted) summary.encrypted++;
      if (cartridge.isNotEncrypted) summary.notEncrypted++;
      if (cartridge.encryption === 'Unknown') summary.encryptionUnknown++;

      // Operational status counts
      if (cartridge.operational) summary.operational++;
      if (cartridge.accessible) summary.accessible++;
      if (cartridge.isWormMedia) summary.wormMedia++;
      if (cartridge.isShared) summary.shared++;
      if (cartridge.isSystemPartition) summary.systemPartition++;

      // Access status counts
      if (cartridge.isAccessibleStatus) summary.accessibleStatus++;
      if (cartridge.isLoadedInUnavailableDrive) summary.loadedInUnavailableDrive++;
      if (cartridge.isLoadedInUnavailableRobot) summary.loadedInUnavailableRobot++;
      if (cartridge.isEjected) summary.ejected++;
      if (cartridge.isSequestered) summary.sequestered++;
      if (cartridge.isLogicallyBlocked) summary.logicallyBlocked++;
      if (cartridge.isVariedOff) summary.variedOff++;
      if (cartridge.isDefectiveElement) summary.defectiveElement++;

      // Owner counts
      if (cartridge.currentOwner && cartridge.currentOwner !== 'Unassigned' && cartridge.currentOwner !== 'N/A') {
        summary.assigned++;
      } else {
        summary.unassigned++;
      }
    });

    return summary;
  }

  /**
   * Get empty summary for when no data is available
   */
  private getEmptySummary(): any {
    return {
      total: 0,
      dataCartridges: 0, cleaningCartridges: 0, fupCartridges: 0, diagnosticCartridges: 0, unassignedCartridges: 0,
      lto1: 0, lto2: 0, lto3: 0, lto4: 0, lto5: 0, lto6: 0, lto7: 0, lto8: 0, lto9: 0, cleaningMedia: 0,
      encrypted: 0, notEncrypted: 0, encryptionUnknown: 0,
      operational: 0, accessible: 0, wormMedia: 0, shared: 0, systemPartition: 0,
      accessibleStatus: 0, loadedInUnavailableDrive: 0, loadedInUnavailableRobot: 0,
      ejected: 0, sequestered: 0, logicallyBlocked: 0, variedOff: 0, defectiveElement: 0,
      assigned: 0, unassigned: 0
    };
  }
}
