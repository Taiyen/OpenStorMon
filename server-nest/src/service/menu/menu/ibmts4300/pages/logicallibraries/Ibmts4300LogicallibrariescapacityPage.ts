import { AbstractLogicalLibrariesCapacityPage } from '../../../tapelibrary/base/AbstractLogicalLibrariesCapacityPage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Request } from 'express';

/**
 * IBM TS4300 Logical Libraries Capacity Page

 */
export class Ibmts4300LogicallibrariescapacityPage extends AbstractLogicalLibrariesCapacityPage {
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