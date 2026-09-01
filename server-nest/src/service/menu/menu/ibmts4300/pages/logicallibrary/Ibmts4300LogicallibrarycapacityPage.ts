import { AbstractLogicalLibraryCapacityPage } from '../../../tapelibrary/base/AbstractLogicalLibraryCapacityPage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Request } from 'express';

/**
 * IBM TS4300 Logical Library Capacity Page
 * Displays capacity graphs for a single logical library
 * Shows both native and compressed capacity metrics for single logical library
 */
export class Ibmts4300LogicallibrarycapacityPage extends AbstractLogicalLibraryCapacityPage {
  hwType: string = HwTypeKey.IBMTS4300;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  /**
   * Get the hardware type for TS4300
   * @returns HwTypeKey.IBMTS4300
   */
  protected getHwType(): HwTypeKey {
    return HwTypeKey.IBMTS4300;
  }

  /**
   * Get the display name for TS4300
   * @returns "IBM TS4300"
   */
  protected getHwTypeDisplayName(): string {
    return 'IBM TS4300';
  }
}