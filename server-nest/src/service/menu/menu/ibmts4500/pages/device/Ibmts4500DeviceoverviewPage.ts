import { GenericTapeLibraryDeviceOverviewPage } from '../../../tapelibrary/base/GenericTapeLibraryDeviceOverviewPage';
import { Request } from 'express';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';

/**
 * IBM TS4500 Device Overview Page 
 */
export class Ibmts4500DeviceoverviewPage extends GenericTapeLibraryDeviceOverviewPage {
  constructor(itemId: string, request: Request, group_id?: string) {
    super(HwTypeKey.IBMTS4500, itemId, request, group_id);
  }
}


