import { AbstractDeviceHealthStatusPage } from '../../../tapelibrary/base/AbstractDeviceHealthStatusPage';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { Request } from 'express';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';

/**
 * IBM TS3500 Device Health Status Page
 */
export class Ibmts3500DevicehealthstatusPage extends AbstractDeviceHealthStatusPage {
  public readonly hwType = HwTypeKey.IBMTS3500;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  protected getHwType(): string {
    return this.hwType;
  }

  async getContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];
    try {
      const healthData = await this.loadDeviceHealthStatusData();
      if (healthData) {
        const healthTab = await this.createHealthStatusTab(healthData);
        tabs.push(healthTab);
      } else {
        tabs.push(this.createNoDataTab('No health status data available'));
      }
    } catch (error) {
      tabs.push(this.createErrorTab(error));
    }
    return tabs;
  }
}
