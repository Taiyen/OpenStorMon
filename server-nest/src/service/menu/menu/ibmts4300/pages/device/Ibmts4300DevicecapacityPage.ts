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
 * IBM TS4300 Device Capacity Page
 * Displays capacity graphs for the TS4300 device
 * Shows both native and compressed capacity metrics for the whole device (logical libraries + unassigned cartridges)
 */
export class Ibmts4300DevicecapacityPage extends TapeLibrarySectionPage {
  hwType: string = HwTypeKey.IBMTS4300;
  protected repository: TapeLibraryRepository;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CAPACITY, group_id);
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  /**
   * Get page title with device information
   * @returns Promise with page title
   */
  protected async getPageTitle(): Promise<string> {
    try {
      const libraryInfo = await this.repository.getLibraryInfo(this.itemId);
      return `IBM TS4300 Device Capacity - ${libraryInfo.libraryName || this.itemId}`;
    } catch (error) {
      //console.warn(`[Ibmts4300DevicecapacityPage.getPageTitle] Could not load device info for ${this.itemId}:`, error);
      return `IBM TS4300 Device Capacity - ${this.itemId}`;
    }
  }

  /**
   * Get content with capacity graphs for the TS4300 device
   * @returns Promise with tabs containing capacity graphs
   */
  protected async getContent(): Promise<Tab<Box>[]> {
    try {
      //console.log(`[Ibmts4300DevicecapacityPage.getContent] itemId: ${this.itemId}`);
      // Use single itemId for this specific device
      const deviceIds = [this.itemId];

      // Create TabFactory for device subsystem with single item
      const tabFactory = new TabFactory(
        ClassKey.TAPE,
        HwTypeKey.IBMTS4300,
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
      //console.error(`[Ibmts4300DevicecapacityPage.getContent] Error creating capacity tabs for device ${this.itemId}:`, error);
      return [];
    }
  }
}