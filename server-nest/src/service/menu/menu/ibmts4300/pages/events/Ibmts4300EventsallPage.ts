import { TapeLibraryEventsPage } from '../../../tapelibrary/pages/events/TapeLibraryEventsPage';
import { Request } from 'express';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';

/**
 * IBM TS4300 Events All Page
 */
export class Ibmts4300EventsallPage extends TapeLibraryEventsPage {
  hwType: string = HwTypeKey.IBMTS4300;
  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.hwType = HwTypeKey.IBMTS4300;
  }
}