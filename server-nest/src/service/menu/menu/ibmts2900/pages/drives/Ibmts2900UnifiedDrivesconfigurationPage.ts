import { UnifiedDrivesConfigurationPage } from '../../../tapelibrary/base/UnifiedDrivesConfigurationPage';
import { TS2900DriveDataLoader } from '../../data-loaders/TS2900DriveDataLoader';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Request } from 'express';

/**
 * IBM TS2900 Unified Drives Configuration Page
 */
export class Ibmts2900UnifiedDrivesconfigurationPage extends UnifiedDrivesConfigurationPage {
  protected dataLoader: TS2900DriveDataLoader;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(HwTypeKey.IBMTS2900, itemId, request, groupId);
    this.dataLoader = new TS2900DriveDataLoader(this.repository);
  }
}

