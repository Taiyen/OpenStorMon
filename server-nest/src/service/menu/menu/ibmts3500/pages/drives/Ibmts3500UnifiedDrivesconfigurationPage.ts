import { UnifiedDrivesConfigurationPage } from '../../../tapelibrary/base/UnifiedDrivesConfigurationPage';
import { TS3500DriveDataLoader } from '../../data-loaders/TS3500DriveDataLoader';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Request } from 'express';

/**
 * IBM TS3500 Unified Drives Configuration Page
 */
export class Ibmts3500UnifiedDrivesconfigurationPage extends UnifiedDrivesConfigurationPage {
  protected dataLoader: TS3500DriveDataLoader;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(HwTypeKey.IBMTS3500, itemId, request, groupId);

    // Initialize TS3500-specific data loader
    this.dataLoader = new TS3500DriveDataLoader(this.repository);
  }
}
