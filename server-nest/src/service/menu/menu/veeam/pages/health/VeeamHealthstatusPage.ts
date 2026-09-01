import { Box, Page, Tab } from "@xormon/common/pageResponse.dto";
import { VeeamSectionPage } from '../../base/VeeamSectionPage';
import { ServerWithDevice } from '../../constants/types';
import { Request } from 'express';

export class VeeamHealthstatusPage extends VeeamSectionPage {
  constructor(itemId?: string, request?: Request, groupId?: string) {
    super(itemId, request, groupId);
    this.isHealthView = true;
    this.initSections();
  }

  protected async getPageTitle(): Promise<string> {
    return 'Veeam Health Status';
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    //console.log('Getting health status for all devices');

    // Get all devices
    const mainDevices = await this.backupRepository.findBySubsystem('manager', '');

    //console.log(`Found ${mainDevices.length} devices, main devices: ${JSON.stringify(mainDevices, null, 2)}`);

    const allServers: ServerWithDevice[] = [];

    // Get only devices that are not parents of other devices
    //const parentDevices = mainDevices.filter(device => device.parents.length === 0);

    // For each device, get its servers
    for (const device of mainDevices) {

      const servers = await this.backupRepository.findBySubsystem('device', device.item_id);

      //console.log(`Found ${servers.length} servers for device ${device.label}`);

      servers.forEach(server => {
        allServers.push({
          ...server,
          device: device.label,
          device_item_id: device.item_id
        } as ServerWithDevice);
      });
    }

    // Render page content - shows both columns (Device and Server)
    const content = await this.renderPageContent(allServers, true, allServers.length > 1);

    // Create tab
    const tab: Tab<Box> = {
      title: 'All',
      content: content
    };

    return [tab];
  }
}