import { TapeLibraryConfigurationBasePage } from './TapeLibraryConfigurationBasePage';
import { TapeLibraryMenuType } from '../constants/types';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { Tab, Box, TextBox } from '@dto/pageResponse.dto';
import { Table } from '../../Table';
import { Request } from 'express';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@const/pageResponse.constants';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { TapeSubsystemConfigurationHelper } from '../helpers/TapeSubsystemConfigurationHelper';
import { URL } from '@xormon/service/menu/menu/URL';

/**
 * Interface for hardware-specific data loading strategies
 */
export interface DriveDataLoader {
  /**
   * Load raw drive data from repository
   * @param itemId Item identifier
   * @returns Promise with raw drive data
   */
  loadData(itemId: string): Promise<any>;

  /**
   * Parse and filter drive data for specific hardware type
   * @param data Raw drive data
   * @returns Processed drive data
   */
  parseData(data: any): any;
}

/**
 * Unified Drives Configuration Page for all tape library types
 * Uses strategy pattern to handle hardware-specific differences
 * while providing consistent functionality across all implementations
 */
export abstract class UnifiedDrivesConfigurationPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType: string;
  protected abstract dataLoader: DriveDataLoader;

  constructor(hwType: HwTypeKey, itemId: string, request: Request, groupId?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, groupId);
    this.hwType = hwType;

    //console.log(`[UnifiedDrivesConfigurationPage] Created for hwType: ${hwType}, itemId: ${itemId}`);
  }

  /**
   * Get the hardware type
   * @returns Hardware type key
   */
  protected getHwType(): HwTypeKey {
    return this.hwType as HwTypeKey;
  }

  /**
   * Get the section title for drives configuration
   * @returns Section title string
   */
  protected getSectionTitle(): string {
    return 'Drives Configuration';
  }

  /**
   * Load configuration data using hardware-specific strategy
   * @returns Promise with configuration data
   */
  protected async loadConfigurationData(): Promise<any> {
    try {
      //console.log(`[UnifiedDrivesConfigurationPage] Loading data for ${this.hwType}`);

      const rawData = await this.dataLoader.loadData(this.itemId);
      if (!rawData) {
        //console.warn(`[UnifiedDrivesConfigurationPage] No raw data found for ${this.itemId}`);
        return null;
      }

      const parsedData = this.dataLoader.parseData(rawData);
      //console.log(`[UnifiedDrivesConfigurationPage] Successfully loaded and parsed data`);

      return parsedData;
    } catch (error) {
      //console.error(`[UnifiedDrivesConfigurationPage] Error loading configuration data:`, error);
      return null;
    }
  }

  /**
   * Create configuration tabs using hardware-specific formatting
   * @param configData Configuration data
   * @returns Array of tabs with boxes
   */
  protected async createConfigurationTabs(configData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    if (!configData || typeof configData !== 'object') {
      //console.warn(`[UnifiedDrivesConfigurationPage] No valid configuration data available`);
      return tabs;
    }

    try {
      // Convert to entries and sort by location if possible
      const drives = Object.entries(configData).sort(([keyA, driveA]: [string, any], [keyB, driveB]: [string, any]) => {
        const locationA = this.extractLocation(driveA) || '';
        const locationB = this.extractLocation(driveB) || '';
        return locationA.localeCompare(locationB);
      });

      // console.log(`[UnifiedDrivesConfigurationPage] Processing ${drives.length} drives`);

      // Dynamically load views from hardware-specific configuration
      const viewConfigs = this.getViewConfigs();

      // Initialize only tables for views that exist
      viewConfigs.forEach(config => {
        const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'drive', config.name);
        if (view && view.keys && view.keys.length > 0) {
          config.table = new Table();
          config.columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'drive', view.keys);
          TapeSubsystemConfigurationHelper.addHeaders(config.table, config.columns);
          //console.log(`[UnifiedDrivesConfigurationPage] Created table for view: ${config.name}`);
        } else {
          //console.log(`[UnifiedDrivesConfigurationPage] Skipping view '${config.name}' - not defined or empty for ${this.hwType}`);
        }
      });

      // Process each drive
      drives.forEach(([driveKey, drive]: [string, any]) => {
        if (typeof drive === 'object' && drive !== null) {
          //console.log('[UnifiedDrivesConfigurationPage] drive', JSON.stringify(drive, null, 2));
          //console.log('[UnifiedDrivesConfigurationPage] driveKey', driveKey);
          try {
            // Process each view configuration that has a table
            viewConfigs.forEach(config => {
              if (config.table && config.columns.length > 0) {
                const row = TapeSubsystemConfigurationHelper.buildRow(drive, config.columns);
                if (row[0]) {
                  row[0].url = URL.generate(this.hwType, 'drive', drive.item_id, undefined, undefined, this.group_id);
                }
                config.table.addRow(row);
              }
            });

          } catch (rowError) {
            //console.error(`[UnifiedDrivesConfigurationPage] Error processing drive ${driveKey}:`, rowError);
          }
        }
      });

      // Add tabs only for views that were successfully created
      viewConfigs.forEach(config => {
        if (config.table) {
          const content: Box[] = [config.table.generateBox()];
          if (config.name === 'environment') {
            content.push({
              type: BOX_TYPE.TextBox,
              text: 'Minimum, maximum and average values are from the last hour.',
              styleClass: TEXT_STYLE_CLASS.st,
            } as TextBox);
          }
          tabs.push({ title: config.title, content });
          //console.log(`[UnifiedDrivesConfigurationPage] Added tab: ${config.title}`);
        }
      });
    } catch (error) {
      //console.error(`[UnifiedDrivesConfigurationPage] Error creating configuration tabs:`, error);
    }

    return tabs;
  }

  /**
   * Fallback method for single-table configuration (required by base class)
   * @returns Table with basic configuration summary
   */
  protected async createConfigurationTable(): Promise<Table> {
    const configData = await this.loadConfigurationData();

    if (!configData) {
      const table = this.createStandardTable(`${this.getHwTypeDisplayName()} Drives Configuration`);
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No drives configuration data available');
      return table;
    }

    // Create a summary table
    const table = this.createStandardTable(`${this.getHwTypeDisplayName()} Drives Configuration`);
    table.addHeader({ value: 'Property', property: 'property', trim: false });
    table.addHeader({ value: 'Value', property: 'value', trim: false });

    // Count drives
    const driveCount = typeof configData === 'object' ? Object.keys(configData).length : 0;
    table.addRow(this.createTableRowData('Total Drives', driveCount.toString()));

    return table;
  }

  /**
   * Extract location information from drive data (hardware-agnostic)
   * @param drive Drive data object
   * @returns Location string or null
   */
  protected extractLocation(drive: any): string | null {
    if (!drive || typeof drive !== 'object') return null;

    // Try common location field patterns
    return drive.location ||
      drive.physicalConfig?.location ||
      drive.position ||
      drive.slot ||
      null;
  }

  /**
   * Get display name for hardware type
   * @returns Human-readable hardware type name
   */
  protected getHwTypeDisplayName(): string {
    switch (this.hwType) {
      case HwTypeKey.IBMTS2900:
        return 'IBM TS2900';
      case HwTypeKey.IBMTS4300:
        return 'IBM TS4300';
      case HwTypeKey.IBMTS4500:
        return 'IBM TS4500';
      case HwTypeKey.QUANTUMSCALAR:
        return 'Quantum Scalar';
      case HwTypeKey.CYBERNETICSVTL:
        return 'Cybernetics VTL';
      default:
        return 'Tape Library';
    }
  }

  /**
   * Get view configurations dynamically from hardware-specific settings
   * @returns Array of view configurations
   */
  private getViewConfigs(): Array<{ name: string; title: string; table: Table | null; columns: any[] }> {
    const viewConfigs: Array<{ name: string; title: string; table: Table | null; columns: any[] }> = [];

    // Get all available views for this hardware type and drive subsystem
    const availableViews = this.getAvailableViews();

    availableViews.forEach(viewName => {
      const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'drive', viewName);
      if (view && view.title) {
        viewConfigs.push({
          name: viewName,
          title: view.title,
          table: null as Table | null,
          columns: [] as any[]
        });
      }
    });

    return viewConfigs;
  }

  /**
   * Get list of available view names for this hardware type
   * @returns Array of view names
   */
  private getAvailableViews(): string[] {
    // Try to get views from configuration helper
    // This is a fallback approach since we don't have a direct method to get all view names
    const commonViewNames = ['overview', 'identification', 'basic', 'technical', 'performance', 'errors', 'environment', 'settings', 'network', 'media', 'type', 'location', 'status', 'legacy'];
    const availableViews: string[] = [];

    commonViewNames.forEach(viewName => {
      const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'drive', viewName);
      if (view && view.keys && view.keys.length > 0) {
        availableViews.push(viewName);
      }
    });

    return availableViews;
  }
}
