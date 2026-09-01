import { AbstractHealthStatusPage } from '../../../tapelibrary/base/AbstractHealthStatusPage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { Request } from 'express';

/**
 * Quantum Scalar Library Health Status Page
 * Displays health status for all Quantum Scalar devices in the system
 */
export class QuantumScalarHealthstatusPage extends AbstractHealthStatusPage {
  public readonly hwType = HwTypeKey.QUANTUMSCALAR;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(itemId, request, groupId);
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
      // console.error('[QuantumScalarHealthstatusPage] Error rendering content:', error);
      return [this.createErrorTab(error)];
    }
  }
}