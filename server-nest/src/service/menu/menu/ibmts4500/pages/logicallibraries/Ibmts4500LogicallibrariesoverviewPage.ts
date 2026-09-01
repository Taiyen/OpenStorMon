import { TapeLibraryPage } from '../../../tapelibrary/base/TapeLibraryPage';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { Request } from 'express';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Summary } from '@xormon/service/menu/menu/Summary';

/**
 * IBM TS4500 Logical Libraries Overview Page
 * Uses Summary component for automatic overview generation
 */
export class Ibmts4500LogicallibrariesoverviewPage extends TapeLibraryPage {
  hwType: string;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.hwType = HwTypeKey.IBMTS4500;
  }

  /**
   * Get page title with logical libraries information
   */
  protected async getPageTitle(): Promise<string> {
    return `IBM TS4500 Logical Libraries Summary`;
  }

  /**
   * Get content using Summary component
   */
  protected async getContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      // Use Summary component - it will automatically use overview definition from Tape.ts
      const summary = await (new Summary(this.itemId, this.request)).gen();
      if (summary) {
        tabs.push(summary);
      }

    } catch (error) {
      // console.error(`[Ibmts4500LogicallibrariesoverviewPage] Error generating summary:`, error);
    }

    return tabs;
  }
}
