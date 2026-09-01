import { TapeLibraryConfigurationBasePage } from '../../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { TapeLibraryMenuType } from '../../../../tapelibrary/constants/types';
import { Table } from '@xormon/service/menu/menu/Table';
import { Request } from 'express';
import { FrameConfigurationFactory } from '../factory/FrameConfigurationFactory';
import { ConstraintViolationError } from 'ldapts';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';

/**
 * Page type enum for different frame configuration pages
 */
export enum FramePageType {
  MULTI_FRAME = 'multi_frame',    // Shows all frames (frames-configuration)
  SINGLE_FRAME = 'single_frame',  // Shows specific frame (frame-configuration)
  COMPONENT = 'component'         // Shows component for specific frame (frame-{component})
}

/**
 * Abstract base class for IBM TS4500 frame configuration pages
 * Provides common functionality for filtering data by frameId and using factory for table creation
 */
export abstract class Ibmts4500FrameConfigurationBase extends TapeLibraryConfigurationBasePage {
  public hwType: string;
  protected frameId: string;
  protected pageType: FramePageType;

  constructor(itemId: string, request: Request, menuType: TapeLibraryMenuType, group_id?: string, frameId?: string) {
    super(itemId, request, menuType, group_id);
    // Determine page type and frameId based on URL pattern
    const { pageType, resolvedFrameId } = this.determinePageType(itemId, frameId);
    this.pageType = pageType;
    this.frameId = resolvedFrameId;

    //console.log(`[Ibmts4500FrameConfigurationBase] Constructor - itemId: ${itemId}, pageType: ${pageType}, frameId: ${resolvedFrameId}, className: ${this.constructor.name}`);
  }

  /**
 * Determine page type and frameId based on class name only
 * All frame ID resolution is done via repository, not URL parsing
 */
  private determinePageType(itemId: string, explicitFrameId?: string): { pageType: FramePageType; resolvedFrameId: string } {
    // If frameId is explicitly provided, use it
    if (explicitFrameId) {
      return {
        pageType: FramePageType.COMPONENT,
        resolvedFrameId: explicitFrameId
      };
    }

    // Determine page type based on class name only
    const className = this.constructor.name;

    // Check if this is a multi-frame page (Ibmts4500FramesconfigurationPage)
    if (className === 'Ibmts4500FramesconfigurationPage') {
      return {
        pageType: FramePageType.MULTI_FRAME,
        resolvedFrameId: 'all'
      };
    }

    // For all other pages, assume component page and get frame ID from repository
    return {
      pageType: FramePageType.COMPONENT,
      resolvedFrameId: 'repository' // Always get from repository
    };
  }

  /**
   * Check if this is a multi-frame page (shows all frames)
   */
  protected isMultiFramePage(): boolean {
    return this.pageType === FramePageType.MULTI_FRAME;
  }

  /**
   * Check if this is a single frame page (shows specific frame)
   */
  protected isSingleFramePage(): boolean {
    return this.pageType === FramePageType.SINGLE_FRAME;
  }

  /**
   * Check if this is a component page (shows component for specific frame)
   */
  protected isComponentPage(): boolean {
    return this.pageType === FramePageType.COMPONENT;
  }



  /**
   * Extract frame ID from location string (e.g., "F1,1,2" -> "F1")
   */
  protected extractFrameFromLocation(location: string): string {
    if (!location) return '';
    const parts = location.split(',');
    return parts[0] || '';
  }

  /**
 * Get frame ID from repository instead of parsing from URL
 * This handles cases where URL is hashed and frame ID cannot be extracted reliably
 */
  protected async getFrameIdFromRepository(): Promise<string> {
    const frameId = await this.repository.getFrameId(this.itemId);
    //console.log(`[Ibmts4500FrameConfigurationBase] getFrameIdFromRepository - itemId: ${this.itemId}, frameId: ${frameId}`);
    return frameId;
  }

  /**
 * Filter data by frame ID based on page type
 */
  protected async filterByFrame(data: any[], frameIdProperty: string = 'frameId'): Promise<any[]> {
    //console.log(`[Ibmts4500FrameConfigurationBase] filterByFrame - isMultiFramePage: ${this.isMultiFramePage()}, data length: ${data.length}`);

    // Multi-frame pages show all data
    if (this.isMultiFramePage()) {
      //console.log(`[Ibmts4500FrameConfigurationBase] filterByFrame - Multi-frame page, returning all data`);
      return data;
    }

    // Single frame and component pages filter by frame
    // Always get frame ID from repository
    const frameLetter = await this.getFrameIdFromRepository();
    //console.log(`[Ibmts4500FrameConfigurationBase] filterByFrame - Component page, filtering for frame: ${frameLetter}`);

    const filteredData = data.filter((item: any) => {
      // Try to find frameId in different possible locations
      let itemFrameId = item[frameIdProperty];

      // If not found on root level, try nested locations
      if (!itemFrameId) {
        // Try physicalConfig.frameId (for drives, slots, etc.)
        if (item.physicalConfig && item.physicalConfig.frameId) {
          itemFrameId = item.physicalConfig.frameId;
        }
        // Try locationInfo.frame (for some components)
        else if (item.locationInfo && item.locationInfo.frame) {
          itemFrameId = this.extractFrameFromLocation(item.locationInfo.frame);
        }
        // Try extracting from location string
        else if (item.location) {
          itemFrameId = this.extractFrameFromLocation(item.location);
        }
      }

      if (!itemFrameId) return false;
      const matches = itemFrameId === frameLetter;
      if (matches) {
        //console.log(`[Ibmts4500FrameConfigurationBase] filterByFrame - Found matching item: ${itemFrameId} === ${frameLetter}`);
      }
      return matches;
    });

    //console.log(`[Ibmts4500FrameConfigurationBase] filterByFrame - Filtered ${filteredData.length} items from ${data.length} total`);
    return filteredData;
  }

  /**
   * Load raw data from repository for given key
   */
  protected async loadRawData(dataKey: string): Promise<any[]> {
    try {
      const parentId = await this.findParentDeviceId();
      const fullKey = `${dataKey}_${parentId}_id`;
      const prop = await this.repository.getPropertiesForItem(fullKey);
      //console.log('[Ibmts4500FrameConfigurationBase] Full key:', fullKey);
      //console.log('[Ibmts4500FrameConfigurationBase] Loaded data:', prop);

      if (!prop || typeof prop.data !== 'string') {
        return [];
      }

      const data = JSON.parse(prop.data);

      // Handle nested data structure: { data: { ... } }
      if (data && data.data && typeof data.data === 'object') {
        return Object.values(data.data);
      }

      // Handle direct data structure: { ... }
      if (data && typeof data === 'object') {
        return Object.values(data);
      }

      return [];
    } catch (error) {
      // console.error(`Error loading ${dataKey} data:`, error);
      return [];
    }
  }

  /**
   * Abstract method to get the data key for this configuration type
   */
  protected abstract getDataKey(): string;

  /**
   * Abstract method to get the frame ID property name in the data
   */
  protected abstract getFrameIdProperty(): string;

  /**
   * Abstract method to get the component type for factory
   */
  protected abstract getComponentType(): string;

  /**
   * Abstract method to get the component name for display
   */
  protected abstract getComponentName(): string;

  /**
   * Get column count for the current component type - used for error messages
   */
  protected getColumnCount(): number {
    const componentType = this.getComponentType();
    const isIndividualPage = !this.isMultiFramePage();

    switch (componentType) {
      case 'slots':
        return isIndividualPage ? 7 : 8;
      // TEMPORARILY DISABLED - Moving drives to logical libraries
      // case 'drives':
      //   return isIndividualPage ? 7 : 8;
      case 'ethernetports':
        return isIndividualPage ? 7 : 8;
      // TEMPORARILY DISABLED - Moving fcports to logical libraries
      // case 'fcports':
      //   return isIndividualPage ? 9 : 10;
      case 'iostations':
        return isIndividualPage ? 9 : 10;
      case 'powersupplies':
        return isIndividualPage ? 6 : 7;
      // TEMPORARILY DISABLED - Moving sasports to logical libraries
      // case 'sasports':
      //   return isIndividualPage ? 8 : 9;
      default:
        return 3;
    }
  }

  /**
   * Load and filter configuration data for this frame
   */
  protected async loadConfigurationData(): Promise<any[]> {
    const rawData = await this.loadRawData(this.getDataKey());
    return await this.filterByFrame(rawData, this.getFrameIdProperty());
  }

  /**
   * Create configuration table using factory pattern
   */
  protected async createConfigurationTable(): Promise<Table> {
    const componentType = this.getComponentType();

    // Use factory to create table based on component type
    switch (componentType) {
      case 'slots':
        return await FrameConfigurationFactory.createSlotsTable(this);
      // TEMPORARILY DISABLED - Moving drives to logical libraries
      // case 'drives':
      //   return await FrameConfigurationFactory.createDrivesTable(this);
      case 'ethernetports':
        return await FrameConfigurationFactory.createEthernetPortsTable(this);
      // TEMPORARILY DISABLED - Moving fcports to logical libraries
      // case 'fcports':
      //   return await FrameConfigurationFactory.createFCPortsTable(this);
      case 'iostations':
        return await FrameConfigurationFactory.createIOStationsTable(this);
      case 'powersupplies':
        return await FrameConfigurationFactory.createPowerSuppliesTable(this);
      // TEMPORARILY DISABLED - Moving sasports to logical libraries
      // case 'sasports':
      //   return await FrameConfigurationFactory.createSASPortsTable(this);
      default:
        throw new Error(`Unknown component type: ${componentType}`);
    }
  }

  protected getSectionTitle(): string {
    if (this.isMultiFramePage()) {
      return `${this.getComponentName()} Configuration`;
    } else if (this.isSingleFramePage()) {
      return `Frame ${this.frameId} Configuration`;
    } else {
      return `${this.getComponentName()} in Frame ${this.frameId}`;
    }
  }

  /**
  * Get the hardware type for this implementation
  * @returns HwTypeKey value
  */
  protected abstract getHwType(): HwTypeKey;
}