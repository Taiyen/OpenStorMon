import { GenericTapeLibraryDeviceOverviewPage } from '../../../tapelibrary/base/GenericTapeLibraryDeviceOverviewPage';
import { Request } from 'express';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';

/**
 * IBM TS4300 Device Overview Page
 * Uses new generic base class for unified implementation across all tape library types
 * Migrated from TapeLibraryDeviceOverviewPage to GenericTapeLibraryDeviceOverviewPage
 */
export class Ibmts4300DeviceoverviewPage extends GenericTapeLibraryDeviceOverviewPage {
  constructor(itemId: string, request: Request, group_id?: string) {
    super(HwTypeKey.IBMTS4300, itemId, request, group_id);
  }
}

