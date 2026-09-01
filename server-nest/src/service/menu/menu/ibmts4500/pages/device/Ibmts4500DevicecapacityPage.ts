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
 * TODO: SMAZAT
 * IBM TS4500 Logical Libraries Capacity Page
 * Displays capacity graphs for a whole logical library
 * Shows both native and compressed capacity metrics for whole logical library
 */
export class Ibmts4500DevicecapacityPage extends TapeLibrarySectionPage {
  hwType: string;
  protected repository: TapeLibraryRepository;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CAPACITY, group_id);
    this.hwType = HwTypeKey.IBMTS4500;
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  /**
   * Get page title with logical library information
   * @returns Promise with page title
   */
  protected async getPageTitle(): Promise<string> {
    try {
      const libraryInfo = await this.repository.getLibraryInfo(this.itemId);
      return `IBM TS4500 Device Capacity - ${libraryInfo.libraryName || this.itemId}`;
    } catch (error) {
      //  console.warn(`[Ibmts4500DevicecapacityPage.getPageTitle] Could not load device info for ${this.itemId}:`, error);
      return `IBM TS4500 Device Capacity - ${this.itemId}`;
    }
  }

  /**
   * Get content with capacity graphs for single logical library
   * @returns Promise with tabs containing capacity graphs
   */
  protected async getContent(): Promise<Tab<Box>[]> {
    try {
      //console.log(`[Ibmts4500DevicecapacityPage.getContent] itemId: ${this.itemId}`);
      // Use single itemId for this specific device
      const deviceIds = [this.itemId];

      // Create TabFactory for device subsystem with single item
      const tabFactory = new TabFactory(
        ClassKey.TAPE,
        HwTypeKey.IBMTS4500,
        'device',
        deviceIds
      );

      tabFactory.addTab("Capacity Total",
        { metric: "capacity_total", color: Color.metric.primary, default: MPDefault.LINE },
        "Capacity Total", undefined, false
      );

      tabFactory.addTab("Compressed Capacity Total",
        { metric: "capacity_compressed_total", color: Color.metric.primary, default: MPDefault.LINE },
        "Compressed Capacity Total", undefined, false
      );

      return tabFactory.getTabs();

    } catch (error) {
      //console.error(`[Ibmts4500DevicecapacityPage.getContent] Error creating capacity tabs for logical library ${this.itemId}:`, error);
      return [];
    }
  }
}