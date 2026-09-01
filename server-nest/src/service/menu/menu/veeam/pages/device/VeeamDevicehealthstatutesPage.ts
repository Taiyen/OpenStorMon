import { Box, Page, Tab } from "@xormon/common/pageResponse.dto";
import { VeeamSectionPage } from '../../base/VeeamSectionPage';
import { Request } from 'express';
import { ServerWithDevice } from '../../constants/types';

/**
 * @unused
 * Page for displaying health status of a Veeam device
 */
export class VeeamDevicehealthstatutesPage extends VeeamSectionPage {
  /**
   * Creates a new instance of VeeamDevicehealthstatutesPage
   * @param itemId Optional item ID
   * @param request Optional request object
   * @param groupId Optional group ID
   */
  constructor(itemId?: string, request?: Request, groupId?: string) {
    super(itemId, request, groupId);
    this.isHealthView = true;
    this.initSections();
  }

  /**
   * Gets the page title
   * @returns Page title
   */
  protected async getPageTitle(): Promise<string> {
    const device = await this.backupRepository.findById(this.itemId);
    return `Health Status - ${device?.label || this.itemId}`;
  }

  /**
   * Renders the page content
   * @returns Promise with tabs containing boxes
   */
  protected async renderContent(): Promise<Tab<Box>[]> {
    // console.log(`Getting health status for device ${this.itemId}`);

    // Get the device
    const device = await this.backupRepository.findById(this.itemId);
    if (!device) {
      console.error(`Device ${this.itemId} not found`);
      return [];
    }

    // Get all servers for this device
    const servers = await this.backupRepository.findBySubsystem('device', this.itemId);
    // console.log(`Found ${servers.length} servers for device ${device.label}`);

    // Add device info to each server
    const serversWithDevice: ServerWithDevice[] = servers.map(server => ({
      ...server,
      device: device.label,
      device_item_id: device.item_id
    }));

    // Render page content - hide device column (all servers are from the same device)
    const content = await this.renderPageContent(serversWithDevice, false, servers.length > 1);

    // Create tab
    const tab: Tab<Box> = {
      title: device.label,
      content: content
    };

    return [tab];
  }
}