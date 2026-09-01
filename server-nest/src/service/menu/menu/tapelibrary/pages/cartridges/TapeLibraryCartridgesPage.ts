import { TapeLibrarySectionPage } from '../../base/TapeLibrarySectionPage';
import { TapeLibraryMenuType } from '../../constants/types';
import { TapeLibraryRepository } from '../../repositories/TapeLibraryRepository';
import { Request } from 'express';
import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { BOX_TYPE, TABLE_STYLE_CLASS, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';

/**
 * Abstract base class for tape library cartridges configuration pages
 * Contains common functionality for cartridges-related pages
 */
export abstract class TapeLibraryCartridgesPage extends TapeLibrarySectionPage {
  public abstract readonly hwType: string;
  protected repository: TapeLibraryRepository;
  protected cartridgeType: string;

  constructor(itemId: string, request: Request, cartridgeType: string, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CARTRIDGES, group_id);
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
    this.cartridgeType = cartridgeType;
  }

  async getContent(): Promise<Tab<Box>[]> {
    try {
      // Load cartridges data using the specific implementation
      const cartridgesData = await this.loadCartridgesData();

      if (!cartridgesData) {
        return [this.createErrorTab(`No ${this.cartridgeType} cartridges configuration data available`)];
      }

      // Create cartridges configuration tabs using the specific implementation
      const tabs = await this.createCartridgesConfigurationTabs(cartridgesData);

      return tabs;
    } catch (error) {
      // console.error(`Error loading tape library ${this.cartridgeType} cartridges configuration:`, error);
      return [this.createErrorTab(`Error loading ${this.cartridgeType} cartridges configuration data`)];
    }
  }

  /**
   * Load cartridges configuration data from repository
   * Data is loaded from 'configuration' property containing cartridgesConfiguration
   */
  protected async loadCartridgesData(): Promise<any> {
    try {
      const result = await this.repository.getPropertyValue(this.itemId, 'configuration');
      const configData = JSON.parse(result);

      // Return specific cartridge type configuration
      const configKey = `${this.cartridgeType}Configuration`;
      return configData[configKey];
    } catch (error) {
      // console.error(`[TapeLibraryCartridgesPage.loadCartridgesData] Error loading ${this.cartridgeType} cartridges data for ${this.itemId}:`, error);
      return null;
    }
  }

  /**
   * Create cartridges configuration tabs
   * Must be implemented by specific cartridge types
   */
  protected abstract createCartridgesConfigurationTabs(cartridgesData: any): Promise<Tab<Box>[]>;

  /**
   * Create cartridges summary table with statistics
   */
  protected createCartridgesSummaryTableBox(cartridgesData: any): Box | null {
    try {
      const table = new Table();
      table.setLabel(`${this.formatCartridgeType()} Summary`);

      table
        .addHeader({ value: 'Property', property: 'property', trim: true })
        .addHeader({ value: 'Value', property: 'value', trim: true });

      const cartridges = Object.values(cartridgesData.data || {}) as any[];
      const totalCartridges = cartridges.length;

      const summaryData = [
        { property: 'Total Cartridges', value: totalCartridges },
        { property: 'Cartridge Type', value: this.formatCartridgeType() }
      ];

      // Add type-specific summary data
      this.addTypeSpecificSummary(summaryData, cartridges);

      summaryData.forEach((item) => {
        table.addRow([
          { order: 0, value: item.property },
          { order: 1, value: String(item.value) }
        ]);
      });

      return table.generateBox();
    } catch (error) {
      // console.error(`Error creating ${this.cartridgeType} cartridges summary table:`, error);
      return null;
    }
  }

  /**
   * Add type-specific summary data
   * Can be overridden by specific cartridge types
   */
  protected addTypeSpecificSummary(summaryData: any[], cartridges: any[]): void {
    // Default implementation - can be overridden
    const accessibleCartridges = cartridges.filter(c => c.accessible === 'normal').length;
    summaryData.push({ property: 'Accessible Cartridges', value: accessibleCartridges });
  }

  /**
   * Create main cartridges configuration table
   */
  protected createCartridgesConfigurationTable(cartridgesData: any): Table | null {
    try {
      const table = new Table();
      table.setLabel(`${this.formatCartridgeType()} Configuration`);
      table.setStretch();

      // Add basic headers
      this.addCartridgeTableHeaders(table);

      const cartridges = Object.values(cartridgesData.data || {});
      cartridges.forEach((cartridge: any) => {
        const row = this.createCartridgeTableRow(cartridge);
        table.addRow(row);
      });

      return table;
    } catch (error) {
      // console.error(`Error creating ${this.cartridgeType} cartridges configuration table:`, error);
      return null;
    }
  }

  /**
   * Add table headers for cartridge configuration table
   * Must be implemented by specific cartridge types
   */
  protected abstract addCartridgeTableHeaders(table: Table): void;

  /**
   * Create table row for cartridge
   * Must be implemented by specific cartridge types
   */
  protected abstract createCartridgeTableRow(cartridge: any): any[];

  /**
   * Format cartridge type for display
   */
  protected formatCartridgeType(): string {
    const typeMap = {
      'dataCartridges': 'Data Cartridges',
      'diagnosticCartridges': 'Diagnostic Cartridges',
      'cleaningCartridges': 'Cleaning Cartridges'
    };
    return typeMap[this.cartridgeType] || this.cartridgeType;
  }

  /**
   * Get color for cartridge state
   */
  protected getStateColor(state: string): string | undefined {
    const stateColors = {
      'normal': '#d4edda',           // Light green
      'unknown': '#f8f9fa',          // Light gray
      'atEndOfLife': '#f8d7da',      // Light red
      'failedVerification': '#f8d7da', // Light red
      'exportQueued': '#fff3cd',     // Light yellow
      'importing': '#d1ecf1',        // Light blue
      'verifying': '#e2e3e5',        // Gray
      'assignmentRequired': '#ffeaa7' // Light orange
    };

    return stateColors[state?.toLowerCase()] || undefined;
  }

  /**
   * Get color for accessible status
   */
  protected getAccessibleColor(accessible: string): string | undefined {
    const accessibleColors = {
      'normal': '#d4edda',    // Light green
      'limited': '#fff3cd',   // Light yellow
      'no': '#f8d7da'         // Light red
    };

    return accessibleColors[accessible?.toLowerCase()] || undefined;
  }

  /**
   * Format timestamp to readable format
   */
  protected formatTimestamp(timestamp: string): string {
    if (!timestamp) return 'N/A';
    try {
      return new Date(timestamp).toLocaleString();
    } catch (error) {
      return timestamp;
    }
  }

  /**
   * Parse timestamp to unix timestamp for table display
   */
  protected parseTimestamp(timestamp: string): number | null {
    if (!timestamp) return null;
    try {
      return Math.floor(new Date(timestamp).getTime() / 1000);
    } catch (error) {
      return null;
    }
  }

  /**
   * Get safe value with fallback to "N/A"
   */
  protected getSafeValue(value: any): string {
    if (value === null || value === undefined || value === '') {
      return 'N/A';
    }
    return String(value);
  }

  /**
   * Convert boolean to Yes/No string
   */
  protected booleanToYesNo(value: boolean | string | undefined): string {
    if (value === undefined || value === null) return 'N/A';
    if (typeof value === 'string') {
      return value.toLowerCase() === 'true' ? 'Yes' : 'No';
    }
    return value ? 'Yes' : 'No';
  }

  /**
   * Create error tab for displaying errors
   */
  protected createErrorTab(errorMessage: string): Tab<Box> {
    return {
      title: 'Error',
      content: [{
        type: BOX_TYPE.TextBox,
        text: errorMessage,
        styleClass: TEXT_STYLE_CLASS.h3
      } as TextBox]
    };
  }
}