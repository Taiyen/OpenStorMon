import { VeeamBRPage } from '../../base/VeeamBRPage';
import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { BOX_TYPE } from '@xormon/common/constants/pageResponse.constants';
import { Request } from 'express';

/**
 * Device Configuration Page - displays configuration tabs for Veeam B&R device
 * Similar to CommvaultClientItemPage
 */
export class VeeamBRDeviceConfigurationPage extends VeeamBRPage {
  constructor(
    itemId?: string,
    request?: Request,
    groupId?: string
  ) {
    super(itemId, request, groupId);
  }

  protected async getPageTitle(): Promise<string> {
    if (!this.itemId) return 'Device Configuration';

    const device = await this.repository.getItemWithProperties(this.itemId);
    return `${device?.label || 'Veeam B&R'} - Configuration`;
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    if (!this.itemId) {
      const errorBox: TextBox = {
        type: BOX_TYPE.TextBox,
        text: 'No device ID provided'
      };
      return [{
        title: 'Error',
        content: [errorBox]
      }];
    }

    // Get device data
    const device = await this.repository.getItemWithProperties(this.itemId);

    if (!device) {
      const errorBox: TextBox = {
        type: BOX_TYPE.TextBox,
        text: 'Device not found'
      };
      return [{
        title: 'Error',
        content: [errorBox]
      }];
    }

    // Use createTabsFromViews from base class (Subsystem.technology.views in configuration)
    const tabs = await this.createTabsFromViews('device', device);

    return tabs;
  }

}
