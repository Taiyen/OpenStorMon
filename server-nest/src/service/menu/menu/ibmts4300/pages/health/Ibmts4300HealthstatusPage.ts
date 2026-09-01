import { Tab, Box } from "@xormon/common/pageResponse.dto";
import { AbstractHealthStatusPage } from '../../../tapelibrary/base/AbstractHealthStatusPage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Request } from 'express';

/**
 * IBM TS4300 Health Status Page
 * Displays health status for all IBM TS4300 devices in the system
 */
export class Ibmts4300HealthstatusPage extends AbstractHealthStatusPage {
  public readonly hwType = HwTypeKey.IBMTS4300;

  constructor(itemId?: string, request?: Request, groupId?: string) {
    super(itemId, request, groupId);
  }

  protected getHwType(): string {
    return this.hwType;
  }

  protected async getContent(): Promise<Tab<Box>[]> {
    try {
      // console.log('[Ibmts4300HealthstatusPage] getContent', this.hwType);
      // Get all devices with health status using base class method
      const devices = await this.getAllDevicesWithHealthStatus();

      // console.log('[Ibmts4300HealthstatusPage] devices', devices);
      // Create devices health status table using base class method
      const content = await this.createDevicesHealthStatusTable(devices);

      // Create tab
      const tab: Tab<Box> = {
        title: 'All Devices',
        content: content
      };

      return [tab];
    } catch (error) {
      //console.error('[Ibmts4300HealthstatusPage] Error rendering content:', error);
      return [this.createErrorTab(error)];
    }
  }
}