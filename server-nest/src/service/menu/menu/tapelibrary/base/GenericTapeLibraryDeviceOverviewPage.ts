import { TapeLibraryDeviceOverviewPage } from './TapeLibraryDeviceOverviewPage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Request } from 'express';

/**
 * Generic Device Overview Page for all tape library types
 * Provides unified constructor interface while maintaining full compatibility
 * with existing TapeLibraryDeviceOverviewPage functionality
 */
export class GenericTapeLibraryDeviceOverviewPage extends TapeLibraryDeviceOverviewPage {
  public readonly hwType: string;

  /**
   * Create a generic device overview page for any tape library type
   * @param hwType Hardware type key (IBMTS4300, IBMTS4500, QUANTUMSCALAR)
   * @param itemId Device item identifier
   * @param request Express request object
   * @param groupId Optional group identifier
   */
  constructor(hwType: HwTypeKey, itemId: string, request: Request, groupId?: string) {
    super(itemId, request, groupId);
    this.hwType = hwType;
  }
}
