import { AbstractLogicalLibraryCapacityPage } from '../../../tapelibrary/base/AbstractLogicalLibraryCapacityPage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Request } from 'express';

/**
 * IBM TS4500 Logical Library Capacity Page
 * Displays capacity graphs for a single logical library
 * Shows both native and compressed capacity metrics for single logical library
 */
export class Ibmts4500LogicallibrarycapacityPage extends AbstractLogicalLibraryCapacityPage {
  hwType: string;
  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.hwType = HwTypeKey.IBMTS4500;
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