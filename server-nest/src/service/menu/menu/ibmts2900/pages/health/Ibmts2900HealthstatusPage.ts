import { Tab, Box } from "@xormon/common/pageResponse.dto";
import { AbstractHealthStatusPage } from '../../../tapelibrary/base/AbstractHealthStatusPage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Request } from 'express';

/**
 * IBM TS2900 Health Status Page
 * Displays health status for all IBM TS2900 devices
 */
export class Ibmts2900HealthstatusPage extends AbstractHealthStatusPage {
  public readonly hwType = HwTypeKey.IBMTS2900;

  constructor(itemId?: string, request?: Request, groupId?: string) {
    super(itemId, request, groupId);
  }

  protected getHwType(): string {
    return this.hwType;
  }

  protected async getContent(): Promise<Tab<Box>[]> {
    try {
      const devices = await this.getAllDevicesWithHealthStatus();
      const content = await this.createDevicesHealthStatusTable(devices);

      const tab: Tab<Box> = {
        title: 'All Devices',
        content: content
      };

      return [tab];
    } catch (error) {
      return [this.createErrorTab(error)];
    }
  }
}
