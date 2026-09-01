import { GenericTapeLibraryDeviceOverviewPage } from '../../../tapelibrary/base/GenericTapeLibraryDeviceOverviewPage';
import { Request } from 'express';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Tab, Box } from '@xormon/common/pageResponse.dto';

/**
 * IBM TS3500 Device Overview Page
 */
export class Ibmts3500DeviceoverviewPage extends GenericTapeLibraryDeviceOverviewPage {
  constructor(itemId: string, request: Request, group_id?: string) {
    super(HwTypeKey.IBMTS3500, itemId, request, group_id);
  }

  /**
   * Override getContent to customize tabs if needed
   */
  protected async getContent(): Promise<Tab<Box>[]> {
    try {
      // Get all tabs from parent class
      const allTabs = await super.getContent();
      return allTabs;
    } catch (error) {
      return [];
    }
  }
}
