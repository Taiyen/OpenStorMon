import { TapeLibrarySectionPage } from '../../../tapelibrary/base/TapeLibrarySectionPage';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { TapeLibraryRepository } from '../../../tapelibrary/repositories/TapeLibraryRepository';
import { Request } from 'express';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { TabFactory, MPDefault } from '../../../TabFactory';
import { Color } from '@const/color.constants';

/**
 * IBM TS4300 Drive Totals Page
 * Displays throughput and activity metrics for drives
 * Shows read/write data rates, compression metrics, mounts and cleaning operations
 */
export class Ibmts4300DrivestotalsPage extends TapeLibrarySectionPage {
  hwType: string;
  protected repository: TapeLibraryRepository;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.TOTALS, group_id);
    this.hwType = HwTypeKey.IBMTS4300;
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  /**
   * Get page title with drive information
   * @returns Promise with page title
   */
  protected async getPageTitle(): Promise<string> {
    try {
      const driveInfo = await this.repository.getItemInfo(this.itemId);
      return `IBM TS4300 Drive Totals - ${driveInfo?.label || this.itemId}`;
    } catch (error) {
      return `IBM TS4300 Drive Totals - ${this.itemId}`;
    }
  }

  /**
   * Get content with totals graphs for drives
   * @returns Promise with tabs containing totals graphs
   */
  protected async getContent(): Promise<Tab<Box>[]> {
    try {

      const tabFactory = new TabFactory(
        ClassKey.TAPE,
        HwTypeKey.IBMTS4300,
        'logicallibrary',
        [this.itemId] // Use current itemId for logicallibrary data
      );

      tabFactory.addTab("Drive Totals",
        [
          { metric: "drives_total", color: Color.metric.data.capacity.total, default: MPDefault.LINE },
          { metric: "drives_with_cartridge", color: Color.metric.data.capacity.used, default: MPDefault.LINE }
        ],
        "Drive Totals", undefined, false
      );

      return tabFactory.getTabs();

    } catch (error) {
      return [];
    }
  }
}
