import { Box, Page, Tab } from "@xormon/common/pageResponse.dto";
import { VeeamSectionPage } from '../../base/VeeamSectionPage';
import { Request } from 'express';
import { ServerWithDevice } from '../../constants/types';

/**
 * Page for displaying configuration of a Veeam backup server
 */
export class VeeamBackupserverconfigPage extends VeeamSectionPage {
  /**
   * Creates a new instance of VeeamBackupserverconfigPage
   * @param itemId Optional item ID
   * @param request Optional request object
   * @param groupId Optional group ID
   */
  constructor(itemId?: string, request?: Request, groupId?: string) {
    super(itemId, request, groupId);
    this.isHealthView = false;
    this.initSections();
  }

  /**
   * Gets the page title
   * @returns Page title
   */
  protected async getPageTitle(): Promise<string> {
    const server = await this.backupRepository.findById(this.itemId);
    return `Configuration - ${server?.label || this.itemId}`;
  }

  /**
   * Renders the page content
   * @returns Promise with tabs containing boxes
   */
  protected async renderContent(): Promise<Tab<Box>[]> {
    // console.log(`Getting configuration for backup server ${this.itemId}`);

    // Get the server with its parent device using the repository
    const { server, parent: device } = await this.backupRepository.findServerWithParent(this.itemId);

    if (!server) {
      console.error(`Server ${this.itemId} not found`);
      return [];
    }

    if (!device) {
      console.error(`Device not found for server ${this.itemId}`);
      return [];
    }

    // Create server with device info
    const serverWithDevice: ServerWithDevice = {
      ...server,
      device: device.label,
      device_item_id: device.item_id
    };

    // Render page content - hide both device and server columns (only one server)
    const content = await this.renderPageContent([serverWithDevice], false, false);

    // Create tab
    const tab: Tab<Box> = {
      title: server.label,
      content: content
    };

    return [tab];
  }
}