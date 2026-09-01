import { UnifiedDrivesConfigurationPage } from '../../../tapelibrary/base/UnifiedDrivesConfigurationPage';
import { TS4300DriveDataLoader } from '../../data-loaders/TS4300DriveDataLoader';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Request } from 'express';

/**
 * IBM TS4300 Unified Drives Configuration Page

 */
export class Ibmts4300UnifiedDrivesconfigurationPage extends UnifiedDrivesConfigurationPage {
  protected dataLoader: TS4300DriveDataLoader;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(HwTypeKey.IBMTS4300, itemId, request, groupId);

    // Initialize TS4300-specific data loader
    this.dataLoader = new TS4300DriveDataLoader(this.repository);

    //console.log(`[Ibmts4300UnifiedDrivesconfigurationPage] Created for itemId: ${itemId}`);
  }
}
