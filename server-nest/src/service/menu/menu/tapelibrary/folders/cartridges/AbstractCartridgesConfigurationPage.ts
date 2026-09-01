import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { AbstractTapeLibraryPage } from '../../base/AbstractTapeLibraryPage';
import { CartridgeType, CartridgeTypeConfig } from './AbstractCartridgesFolder';
import { TapeLibraryCartridgesBasePage } from '../../base/TapeLibraryCartridgesBasePage';
import { Request } from 'express';

/**
 * Abstract base class for cartridges configuration page
 * Provides tab-based interface for different cartridge types
 * Uses existing TapeLibraryCartridgesBasePage infrastructure
 */
export abstract class AbstractCartridgesConfigurationPage extends AbstractTapeLibraryPage {

  /**
   * Get cartridge types supported by this device
   */
  abstract getCartridgeTypes(): CartridgeTypeConfig[];

  /**
   * Load data for specific cartridge type
   * Must be implemented by concrete classes to load appropriate data
   */
  abstract loadCartridgeData(cartridgeType: CartridgeType): Promise<any[]>;

  /**
   * Create table for specific cartridge type
   * Must be implemented by concrete classes to create appropriate table
   */
  abstract createCartridgeTable(cartridgeType: CartridgeType, data: any[]): Box;

  /**
   * Get page title
   */
  abstract getPageTitle(): Promise<string>;

  /**
 * Generate content with tabs for each cartridge type
 */
  async getContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];
    const cartridgeTypes = this.getCartridgeTypes();

    // Create tab for each cartridge type
    for (const cartridgeConfig of cartridgeTypes) {
      try {
        // Load data directly using abstract methods
        const cartridgesData = await this.loadCartridgeData(cartridgeConfig.type);

        // Create table with the data
        const table = this.createCartridgeTable(cartridgeConfig.type, cartridgesData);

        const tab = {
          title: cartridgeConfig.label,
          content: [table]
        };
        tabs.push(tab);
      } catch (error) {
        console.error(`[AbstractCartridgesConfigurationPage] Error loading ${cartridgeConfig.type} data:`, error);
        // Create empty tab with error message
        const errorTab = await this.createErrorTab(cartridgeConfig, error);
        tabs.push(errorTab);
      }
    }

    return tabs;
  }

  /**
   * Create empty tab when no data is available
   */
  protected async createEmptyTab(cartridgeConfig: CartridgeTypeConfig): Promise<Tab<Box>> {
    // This will be implemented by concrete classes
    throw new Error('createEmptyTab must be implemented by concrete class');
  }

  /**
   * Create error tab when data loading fails
   */
  protected async createErrorTab(cartridgeConfig: CartridgeTypeConfig, error: any): Promise<Tab<Box>> {
    // This will be implemented by concrete classes
    throw new Error('createErrorTab must be implemented by concrete class');
  }
}