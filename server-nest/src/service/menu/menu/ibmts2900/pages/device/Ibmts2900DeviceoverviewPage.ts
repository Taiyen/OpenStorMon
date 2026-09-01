import { GenericTapeLibraryDeviceOverviewPage } from '../../../tapelibrary/base/GenericTapeLibraryDeviceOverviewPage';
import { Request } from 'express';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Tab, Box } from '@xormon/common/pageResponse.dto';

/**
 * IBM TS2900 Device Overview Page
 * Custom implementation that excludes the Drive Totals tab
 */
export class Ibmts2900DeviceoverviewPage extends GenericTapeLibraryDeviceOverviewPage {
  constructor(itemId: string, request: Request, group_id?: string) {
    super(HwTypeKey.IBMTS2900, itemId, request, group_id);
  }

  /**
   * Override getContent to include only Summary and Drive Usage tabs
   * (excludes Drive Totals tab)
   */
  protected async getContent(): Promise<Tab<Box>[]> {
    try {
      // Get all tabs from parent class
      const allTabs = await super.getContent();

      // Filter out the "Drive Totals" tab - keep only "Summary" and "Drive Usage"
      return allTabs.filter(tab => tab.title !== 'Drive Totals');

    } catch (error) {
      return [];
    }
  }
}
