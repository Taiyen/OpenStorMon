import { TapeLibraryPage } from './TapeLibraryPage';
import { TapeLibraryRepository } from '../repositories/TapeLibraryRepository';
import { Request } from 'express';
import { Box, Tab } from '@xormon/common/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { validate as validateUUID } from 'uuid';
import { TapeLibraryConfigurationHelper } from '../helpers/TapeLibraryConfigurationHelper';
import { TapeLibraryCartridgeType } from '../constants/types';

/**
 * Base class for all cartridge types (data, cleaning, diagnostic)
 * Provides common functionality for displaying cartridge data in table format
 */
export abstract class TapeLibraryCartridgesBasePage extends TapeLibraryPage {
  public abstract readonly hwType: string;
  protected repository: TapeLibraryRepository;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }



  /**
   * Find the correct device ID among parents (remove prefixes/suffixes and validate UUID)
   * If this.itemId is already a valid UUID, use it directly
   */
  protected async findParentDeviceId(): Promise<string | null> {
    try {
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

      // First check if this.itemId is already a valid UUID (e.g. for TS4500)
      if (uuidRegex.test(this.itemId)) {
        //console.log(`[TapeLibraryCartridgesBasePage] Using itemId as device ID: ${this.itemId}`);
        return this.itemId;
      }

      // If not, search among parents (for other tape libraries)
      const parents = await this.repository.getParents(this.itemId);

      for (let parent of parents) {
        let clean = parent.replace(/^(logicallibraries_|library_)/, '').replace(/_id$/, '');
        if (uuidRegex.test(clean)) {
          //console.log(`[TapeLibraryCartridgesBasePage] Found parent device ID: ${clean}`);
          return clean;
        }
      }

      //console.log(`[TapeLibraryCartridgesBasePage] No valid UUID found in parents for itemId: ${this.itemId}`);
      return null;
    } catch (error) {
      //console.error(`[TapeLibraryCartridgesBasePage] Error finding parent device ID:`, error);
      return null;
    }
  }

  /**
   * Load cartridges data based on type
   */
  protected async loadCartridgesData(cartridgeType: TapeLibraryCartridgeType): Promise<any[]> {
    // Find parent logical library hashId
    const parentId = await this.findParentDeviceId();

    //console.log('[TapeLibraryCartridgesBasePage] Parent ID:', parentId, 'and itemId:', this.itemId, 'and cartridgeType:', cartridgeType);
    if (parentId) {
      // Load property for this cartridge type
      const propertyName = `${cartridgeType}_cartridges_${parentId}_id`;
      //console.log('[TapeLibraryCartridgesBasePage] Property Name:', propertyName);
      let properties = await this.repository.getPropertiesForItem(propertyName);
      //console.log('[TapeLibraryCartridgesBasePage] Properties:', properties);
      if (typeof properties === 'string') {
        try { properties = JSON.parse(properties); } catch { return []; }
      }

      // Find the first available logical library key (hashId)
      const logicalLibraryKey = properties && typeof properties === 'object' ? Object.keys(properties)[0] : undefined;
      //console.log('[TapeLibraryCartridgesBasePage] Logical Library Key:', logicalLibraryKey);

      if (logicalLibraryKey) {
        let parentObj = properties[logicalLibraryKey];
        if (typeof parentObj === 'string') {
          //console.log('[TapeLibraryCartridgesBasePage] Parent Object:', parentObj);
          try { parentObj = JSON.parse(parentObj); } catch { return []; }
        }
        if (parentObj !== undefined && parentObj !== null && typeof parentObj === 'object' && (parentObj as any).data) {
          let dataObj = (parentObj as any).data;
          //console.log('[TapeLibraryCartridgesBasePage] Data Object:', dataObj);
          if (typeof dataObj === 'string') {
            try { dataObj = JSON.parse(dataObj); } catch { return []; }
          }
          if (typeof dataObj === 'object') {
            //console.log('[TapeLibraryCartridgesBasePage] Data Object Values:', Object.values(dataObj));
            return Object.values(dataObj);
          }
        }
      }
      //console.log('[TapeLibraryCartridgesBasePage] No data found');
      return [];
    } else {
      // Fallback: load unassigned cartridges (flat object)
      let hostcfgId = this.itemId;
      if (hostcfgId.startsWith('unassigned_cartridges_')) {
        hostcfgId = hostcfgId.replace('unassigned_cartridges_', '').replace(/_id$/, '');
      }
      const propertyName = `unassigned_cartridges_${hostcfgId}_id`;
      let properties = await this.repository.getPropertiesForItem(propertyName);
      if (typeof properties === 'string') {
        try { properties = JSON.parse(properties); } catch { return []; }
      }
      if (properties && typeof properties === 'object' && properties.data) {
        let dataObj = properties.data;
        if (typeof dataObj === 'string') {
          try { dataObj = JSON.parse(dataObj); } catch { return []; }
        }
        if (typeof dataObj === 'object') {
          return this.parseCartridgesData(dataObj);
        }
      }
      return [];
    }
  }

  /**
   * Parse cartridges data from properties using generic helper
   */
  protected parseCartridgesData(properties: Record<string, string>): any[] {
    return TapeLibraryConfigurationHelper.parseGenericDataMap(properties);
  }

  /**
   * Create cartridges table with rich information
   * Subclasses can override to customize columns
   */
  protected createCartridgesTable(data: any[], cartridgeType: TapeLibraryCartridgeType): Box {
    const table = new Table();
    table.setLabel(`${this.getCartridgeTypeDisplayName(cartridgeType)} Configuration`);

    // Add headers - subclasses can override
    this.addTableHeaders(table, cartridgeType);

    // Add data rows
    data.forEach(cartridge => {
      table.addRow(this.createTableRow(cartridge, cartridgeType));
    });

    return table.generateBox();
  }

  /**
   * Get display name for cartridge type
   */
  protected getCartridgeTypeDisplayName(cartridgeType: TapeLibraryCartridgeType): string {
    switch (cartridgeType) {
      case 'data': return 'Data Cartridges';
      case 'cleaning': return 'Cleaning Cartridges';
      case 'diagnostic': return 'Diagnostic Cartridges';
      case 'unassigned': return 'Unassigned Cartridges';
      default: return 'Cartridges';
    }
  }

  /**
   * Add table headers - can be overridden by subclasses
   */
  protected addTableHeaders(table: Table, cartridgeType: TapeLibraryCartridgeType): void {
    // Default headers - subclasses can override
    table
      .addHeader({ value: 'Cartridge ID', property: 'cartridgeId', trim: true })
      .addHeader({ value: 'Media Type', property: 'mediaType', trim: true })
      .addHeader({ value: 'Location', property: 'location', trim: true })
      .addHeader({ value: 'Status', property: 'status', trim: true })
      .addHeader({ value: 'Logical Library', property: 'logicalLibrary', trim: true })
      .addHeader({ value: 'Native Capacity (TB)', property: 'nativeCapacity', number: true, trim: true })
      .addHeader({ value: 'Used Capacity (TB)', property: 'usedCapacity', number: true, trim: true })
      .addHeader({ value: 'Usage %', property: 'usagePercent', number: true, trim: true })
      .addHeader({ value: 'Free Capacity (TB)', property: 'freeCapacity', number: true, trim: true })
      .addHeader({ value: 'Last Access', property: 'lastAccess', trim: true });
  }

  /**
   * Create table row - can be overridden by subclasses
   */
  protected createTableRow(cartridge: any, cartridgeType: TapeLibraryCartridgeType): any[] {
    //console.log('[TapeLibraryCartridgesBasePage] Creating table row for cartridge:', JSON.stringify(cartridge, null, 2));
    let location = 'N/A';
    if (cartridge.LocationType && (cartridge.PhysicalNumber !== undefined && cartridge.PhysicalNumber !== null)) {
      location = `${cartridge.LocationType} ${cartridge.PhysicalNumber}`;
    } else if (cartridge.LocationType && cartridge.elementAddress) {
      location = `${cartridge.LocationType} ${cartridge.elementAddress}`;
    } else if (cartridge.location && cartridge.elementAddress) {
      location = `${cartridge.location} ${cartridge.elementAddress}`;
    } else if (cartridge.location) {
      location = cartridge.location;
    }

    const logicalLibrary = cartridge.logicalLibraryName || (cartridge.assignmentConfig && cartridge.assignmentConfig.logicalLibraryName) || 'Unassigned';

    const nativeCapacity = this.getCapacityValue(cartridge, 'nativeCapacityTB', 'mediaConfig.nativeCapacityTB', 'capacityConfig.nativeCapacityTB');
    const compressedCapacity = this.getCapacityValue(cartridge, 'compressedCapacityTB', 'mediaConfig.compressedCapacityTB', 'capacityConfig.compressedCapacityTB');
    const usedCapacity = this.getCapacityValue(cartridge, 'usedCapacityTB', 'mediaConfig.usedCapacityTB', 'capacityConfig.usedCapacityTB');
    const usagePercent = this.getCapacityValue(cartridge, 'usedCapacityPercent', 'mediaConfig.usedCapacityPercent', 'capacityConfig.usedCapacityPercent');
    const freeCapacity = this.getCapacityValue(cartridge, 'freeCapacityTB', 'mediaConfig.freeCapacityTB', 'capacityConfig.freeCapacityTB');

    const nativeCapacityWithTooltip = compressedCapacity > 0 ? `${nativeCapacity} (Compressed: ${compressedCapacity} TB)` : nativeCapacity;

    return [
      { order: 0, value: this.getSafeValue(cartridge.id || cartridge.barcode || cartridge.volser) },
      { order: 1, value: this.getSafeValue(cartridge.mediaType || cartridge.generation) },
      { order: 2, value: location },
      { order: 3, value: this.getSafeValue(cartridge.status) },
      { order: 4, value: logicalLibrary },
      { order: 5, value: nativeCapacity, tooltip: nativeCapacityWithTooltip },
      { order: 6, value: usedCapacity },
      { order: 7, value: usagePercent },
      { order: 8, value: freeCapacity },
      { order: 9, value: this.getSafeValue(cartridge.lastAccess || cartridge.mostRecentUsage) }
    ];
  }

  /**
   * Get page content - single tab with lazy table
   */
  async getContent(): Promise<Tab<Box>[]> {
    try {
      const cartridgeType = this.getCartridgeType();
      const data = await this.loadCartridgesData(cartridgeType);
      //    console.log('[TapeLibraryCartridgesBasePage] Data:', JSON.stringify(data, null, 2));
      const tab: Tab<Box> = {
        title: `${this.getCartridgeTypeDisplayName(cartridgeType)} Configuration`,
        content: [this.createCartridgesTable(data, cartridgeType)]
      };

      return [tab];
    } catch (error) {
      console.error(`[${this.constructor.name}.getContent] Error:`, error);
      return [this.createErrorTab(error)];
    }
  }

  /**
   * Get cartridge type - must be implemented by subclasses
   */
  protected abstract getCartridgeType(): TapeLibraryCartridgeType;

  protected getSafeValue(value: any): string {
    return TapeLibraryConfigurationHelper.getSafeValue(value);
  }

  protected booleanToYesNo(value: boolean | undefined): string {
    return TapeLibraryConfigurationHelper.booleanToYesNo(value);
  }

  protected createErrorTab(error: any): Tab<Box> {
    const errorTable = new Table();
    errorTable.setLabel('Error Loading Data');
    errorTable.addHeader({ value: 'Error Message', property: 'error', trim: false });
    errorTable.addRow([
      { order: 0, value: error?.message || 'Unknown error occurred' }
    ]);

    return {
      title: 'Error',
      content: [errorTable.generateBox()]
    };
  }

  /**
   * Get capacity value from cartridge object, checking multiple possible locations
   */
  protected getCapacityValue(cartridge: any, ...paths: string[]): number {
    for (const path of paths) {
      const value = this.getNestedValue(cartridge, path);

      if (value !== null && value !== undefined && !isNaN(Number(value))) {
        // console.log(`[getCapacityValue] returning value: ${Number(value)} for path: ${path}`);
        return Number(value);
      }
    }
    return 0;
  }

  /**
   * Get nested value from object using dot notation
   */
  protected getNestedValue(obj: any, path: string): any {
    return path.split('.').reduce((current, key) => {
      return current && current[key] !== undefined ? current[key] : null;
    }, obj);
  }

  /**
   * Format capacity value with TB unit
   */
  protected formatCapacity(value: number): string {
    if (value === 0 || isNaN(value)) {
      return 'N/A';
    }
    return `${value.toFixed(2)} TB`;
  }

  protected getUtilizationColor(utilization: number | null): string | undefined {
    return TapeLibraryConfigurationHelper.getUtilizationColor(utilization);
  }
  /**
   * Format usage percentage with % unit and color coding
   */
  protected formatUsagePercent(value: number): string {
    if (value === 0 || isNaN(value)) {
      return 'N/A';
    }
    const percentage = value;
    let color = '';

    if (percentage >= 90) {
      color = 'red';
    } else if (percentage >= 70) {
      color = 'orange';
    } else if (percentage >= 50) {
      color = 'yellow';
    } else {
      color = 'green';
    }

    return `${percentage.toFixed(1)}%`;
  }
}