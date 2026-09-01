import { AbstractLogicalLibrariesCapacityPage } from '../../../tapelibrary/base/AbstractLogicalLibrariesCapacityPage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Request } from 'express';

/**
 * IBM TS4500 Logical Libraries Capacity Page
 * Displays capacity graphs for a whole logical library
 * Shows both native and compressed capacity metrics for whole logical library
 */
export class Ibmts4500LogicallibrariescapacityPage extends AbstractLogicalLibrariesCapacityPage {

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  /**
   * Get the hardware type for TS4500
   * @returns HwTypeKey.IBMTS4500
   */
  protected getHwType(): HwTypeKey {
    return HwTypeKey.IBMTS4500;
  }

  /**
   * Get the display name for TS4500
   * @returns "IBM TS4500"
   */
  protected getHwTypeDisplayName(): string {
    return 'IBM TS4500';
  }
}