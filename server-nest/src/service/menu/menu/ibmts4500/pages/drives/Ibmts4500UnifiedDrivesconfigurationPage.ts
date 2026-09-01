import { UnifiedDrivesConfigurationPage } from '../../../tapelibrary/base/UnifiedDrivesConfigurationPage';
import { TS4500DriveDataLoader } from '../../data-loaders/TS4500DriveDataLoader';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Request } from 'express';

/**
 * IBM TS4500 Unified Drives Configuration Page
 */
export class Ibmts4500UnifiedDrivesconfigurationPage extends UnifiedDrivesConfigurationPage {
  protected dataLoader: TS4500DriveDataLoader;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(HwTypeKey.IBMTS4500, itemId, request, groupId);

    // Initialize TS4500-specific data loader
    this.dataLoader = new TS4500DriveDataLoader(this.repository);

    //console.log(`[Ibmts4500UnifiedDrivesconfigurationPage] Created for itemId: ${itemId}`);
  }
}
