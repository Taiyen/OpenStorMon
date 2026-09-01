import { AbstractHealthStatusPage } from '../../../tapelibrary/base/AbstractHealthStatusPage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { Request } from 'express';

/**
 * IBM TS4500 Library Health Status Page
 * Displays health status for all IBM TS4500 devices in the system
 */
export class Ibmts4500HealthstatusPage extends AbstractHealthStatusPage {
  public readonly hwType = HwTypeKey.IBMTS4500;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  protected getHwType(): string {
    return this.hwType;
  }

  async getContent(): Promise<Tab<Box>[]> {
    try {
      // Get all devices with health status using base class method
      const devices = await this.getAllDevicesWithHealthStatus();

      // Create devices health status table using base class method
      const content = await this.createDevicesHealthStatusTable(devices);

      // Create tab
      const tab: Tab<Box> = {
        title: 'All Devices',
        content: content
      };

      return [tab];
    } catch (error) {
      // console.error('[Ibmts4500HealthstatusPage] Error rendering content:', error);
      return [this.createErrorTab(error)];
    }
  }
}