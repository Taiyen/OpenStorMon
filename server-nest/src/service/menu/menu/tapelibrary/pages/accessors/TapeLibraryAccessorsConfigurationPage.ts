import { TapeLibraryConfigurationBasePage } from '../../base/TapeLibraryConfigurationBasePage';
import { TapeLibraryMenuType } from '../../constants/types';
import { Request } from 'express';
import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';

/**
 * Abstract base class for tape library accessors configuration pages
 * Provides common functionality for displaying accessor/robot configuration data
 * Each concrete implementation should provide specific configuration tables for their tape library type
 */
export abstract class TapeLibraryAccessorsConfigurationPage extends TapeLibraryConfigurationBasePage {

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
  }

  /**
   * Get content for accessors configuration page
   * Each implementation should override createConfigurationTabs to provide specific tables
   */
  async getContent(): Promise<Tab<Box>[]> {
    try {
      const configData = await this.loadConfigurationData();
      if (!configData) {
        return [this.createErrorTab('No configuration data available')];
      }

      return await this.createConfigurationTabs(configData);
    } catch (error) {
      // console.error(`[${this.constructor.name}.getContent] Error loading configuration for ${this.itemId}:`, error);
      return [this.createErrorTab(error)];
    }
  }

  /**
   * Load configuration data - must be implemented by concrete classes
   */
  protected abstract loadConfigurationData(): Promise<any>;

  /**
   * Create configuration tabs - must be implemented by concrete classes
   */
  protected abstract createConfigurationTabs(configData: any): Promise<Tab<Box>[]>;

  /**
   * Helper method to create error tab
   */
  protected createErrorTab(error: any): Tab<Box> {
    return {
      title: 'Configuration Error',
      content: [{
        type: BOX_TYPE.TextBox,
        text: `Error loading accessors configuration: ${error.message || error}`,
        styleClass: TEXT_STYLE_CLASS.h3
      } as TextBox]
    };
  }
}