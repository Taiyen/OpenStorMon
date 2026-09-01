import { AbstractTapeLibraryPage } from './AbstractTapeLibraryPage';
import { TapeLibraryRepository } from '../repositories/TapeLibraryRepository';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Request } from 'express';
import { URL } from '../../URL';

/**
 * Abstract base class for cartridges configuration pages
 * Contains common logic for loading cartridges data
 */
export abstract class AbstractCartridgesConfigurationPage extends AbstractTapeLibraryPage {
  protected repository: TapeLibraryRepository;

  constructor(hwType: HwTypeKey, itemId: string, request: Request, parentId?: string) {
    super(hwType, itemId, request, parentId);
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  /**
   * Generic method to load cartridges data from properties
   */
  protected async loadCartridgesData(cartridgeType: string, filterByLogicalLibrary: boolean = true): Promise<any[]> {
    try {
      // console.log(`[${this.constructor.name}] Loading ${cartridgeType} cartridges`);

      const parentId = await this.findParentDeviceId();
      if (!parentId) {
        // console.error(`[${this.constructor.name}] No parent device ID found`);
        return [];
      }

      const propertyName = `${cartridgeType}_cartridges_${parentId}_id`;
      let properties = await this.repository.getPropertiesForItem(propertyName);

      if (typeof properties === 'string') {
        try {
          properties = JSON.parse(properties);
        } catch (error) {
          // console.error(`[${this.constructor.name}] Error parsing properties:`, error);
          return [];
        }
      }

      if (properties && typeof properties === 'object' && properties.data) {
        let dataObj = properties.data;
        if (typeof dataObj === 'string') {
          try {
            dataObj = JSON.parse(dataObj);
          } catch (error) {
            // console.error(`[${this.constructor.name}] Error parsing data JSON:`, error);
            return [];
          }
        }

        if (typeof dataObj === 'object') {
          let cartridgesArray = Object.entries(dataObj);

          // Filter by logical library if requested
          // Not working for now, because of the way the data is collected
          if (filterByLogicalLibrary) {
            const logicalLibraryName = await this.repository.getLogicalLibraryName(this.itemId);
            cartridgesArray = cartridgesArray.filter(([key, cartridge]: [string, any]) => {
              const cartridgeLogicalLibrary = cartridge.assignmentConfig?.logicalLibrary ||
                cartridge.physicalConfig?.logicalLibrary ||
                cartridge.logicalLibrary;
              return cartridgeLogicalLibrary === logicalLibraryName;
            });
          }

          // Map cartridges using the specific mapping method
          const mappedCartridges = cartridgesArray.map(([key, cartridge]: [string, any]) =>
            this.mapCartridgeData(cartridge, cartridgeType)
          );

          // console.log(`[${this.constructor.name}] Processed ${cartridgeType} cartridges:`, mappedCartridges.length);
          return mappedCartridges;
        }
      }

      // console.log(`[${this.constructor.name}] No valid ${cartridgeType} cartridges found`);
      return [];
    } catch (error) {
      // console.error(`[${this.constructor.name}] Error loading ${cartridgeType} cartridges:`, error);
      return [];
    }
  }

  /**
   * Abstract method to be implemented by subclasses for specific cartridge mapping
   */
  protected abstract mapCartridgeData(cartridge: any, cartridgeType: string): any;

  /**
   * Find parent device ID from itemId or parents
   */
  protected async findParentDeviceId(): Promise<string | null> {
    try {
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

      // First check if this.itemId is already a valid UUID (e.g. for TS4500)
      if (uuidRegex.test(this.itemId)) {
        // console.log(`[${this.constructor.name}] Using itemId as device ID: ${this.itemId}`);
        return this.itemId;
      }

      // If not, search among parents (for other tape libraries)
      const parents = await this.repository.getParents(this.itemId);

      for (let parent of parents) {
        let clean = parent.replace(/^(logicallibraries_|library_)/, '').replace(/_id$/, '');
        if (uuidRegex.test(clean)) {
          // console.log(`[${this.constructor.name}] Found parent device ID: ${clean}`);
          return clean;
        }
      }

      // console.log(`[${this.constructor.name}] No valid UUID found in parents for itemId: ${this.itemId}`);
      return null;
    } catch (error) {
      // console.error(`[${this.constructor.name}] Error finding parent device ID:`, error);
      return null;
    }
  }

  /**
   * Helper method to safely get values
   */
  protected getSafeValue(value: any): string {
    if (value === null || value === undefined) {
      return 'N/A';
    }
    return String(value);
  }

  /**
   * Helper method to get capacity values from nested paths with formatting
   */
  protected getCapacityValue(cartridge: any, ...paths: string[]): number {
    for (const path of paths) {
      const value = this.getNestedValue(cartridge, path);
      if (value !== null && value !== undefined && !isNaN(Number(value))) {
        return Number(Number(value).toFixed(2));
      }
    }
    return 0;
  }

  /**
 * Convert date string to timestamp in seconds
 * @param date Date string
 * @returns Timestamp in seconds or null if date is invalid
 */
  protected dateToTimestamp(date: string | undefined): number | null {
    if (!date) return null;

    try {
      const parsedDate = new Date(date);
      if (isNaN(parsedDate.getTime())) return null;
      return parsedDate.getTime() / 1000;
    } catch {
      return null;
    }
  }

  /**
   * Helper method to format capacity values for display
   */
  protected formatCapacityValue(value: number): string {
    return value.toFixed(2);
  }

  /**
   * Helper method to create logical library URL
   */
  protected createLogicalLibraryUrl(logicalLibraryHashId: string, pageType: string = 'logicallibrary-overview'): string {
    if (!logicalLibraryHashId || logicalLibraryHashId === 'Unassigned' || logicalLibraryHashId === 'Not Set') {
      return '';
    }
    // this.group_id may hold parentId (legacy ctor) — read server-group id from request query
    const groupId = typeof this.request?.query?.group_id === 'string' ? this.request.query.group_id : undefined;
    return URL.generate(this.hwType, pageType, logicalLibraryHashId, undefined, undefined, groupId);
  }

  /**
   * Helper method to get logical library display value
   */
  protected getLogicalLibraryDisplay(logicalLibrary: string, cartridgeType: string): string {
    if (!logicalLibrary || logicalLibrary === 'Unassigned' || logicalLibrary === 'Not Set') {
      return cartridgeType === 'unassigned' ? 'Not Set' : 'Unassigned';
    }
    return logicalLibrary;
  }

  /**
   * Helper method to create location display
   */
  protected createLocationDisplay(cartridge: any): string {
    const physicalNumber = cartridge.PhysicalNumber || cartridge.physicalNumber;
    const elementAddress = cartridge.elementAddress;
    const locationType = cartridge.LocationType || cartridge.locationType;

    if (physicalNumber && elementAddress) {
      return `${locationType} ${physicalNumber}`;
    }
    return 'N/A';
  }

  /**
   * Helper method to get nested values from objects
   */
  protected getNestedValue(obj: any, path: string): any {
    return path.split('.').reduce((current, key) => {
      return current && current[key] !== undefined ? current[key] : null;
    }, obj);
  }

  /**
   * Helper method to convert boolean values to Yes/No
   */
  protected booleanToYesNo(value: boolean | string | undefined): string {
    if (value === undefined || value === null) return 'N/A';
    if (typeof value === 'string') {
      const lowerValue = value.toLowerCase();
      if (lowerValue === 'true' || lowerValue === 'yes' || lowerValue === '1') return 'Yes';
      if (lowerValue === 'false' || lowerValue === 'no' || lowerValue === '0') return 'No';
      return value;
    }
    return value ? 'Yes' : 'No';
  }
}