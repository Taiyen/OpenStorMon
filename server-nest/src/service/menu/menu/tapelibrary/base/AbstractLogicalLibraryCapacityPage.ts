import { TapeLibrarySectionPage } from './TapeLibrarySectionPage';
import { TapeLibraryMenuType } from '../constants/types';
import { TapeLibraryRepository } from '../repositories/TapeLibraryRepository';
import { Request } from 'express';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { TabFactory, MPDefault } from '../../TabFactory';
import { Color } from '@const/color.constants';

/**
 * Abstract base class for Logical Library Capacity Pages
 * Provides common functionality for TS4300 and TS4500 capacity pages
 * Concrete implementations should extend this class and set their specific hwType
 */
export abstract class AbstractLogicalLibraryCapacityPage extends TapeLibrarySectionPage {
  protected repository: TapeLibraryRepository;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CAPACITY, group_id);
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  /**
   * Get page title with logical library information
   * @returns Promise with page title
   */
  protected async getPageTitle(): Promise<string> {
    try {
      // Get logical libraries and find the specific one
      const logicalLibraries = await this.repository.getLogicalLibraries(''); // We'll need parent library
      const logicalLibrary = logicalLibraries.find(lib => lib.logicalLibraryId === this.itemId);

      return `${this.getHwTypeDisplayName()} Logical Library Capacity - ${logicalLibrary?.logicalLibraryName || this.itemId}`;
    } catch (error) {
      console.warn(`[${this.constructor.name}.getPageTitle] Could not load logical library info for ${this.itemId}:`, error);
      return `${this.getHwTypeDisplayName()} Logical Library Capacity - ${this.itemId}`;
    }
  }

  /**
   * Get content with capacity graphs for logical library
   * @returns Promise with tabs containing capacity graphs
   */
  protected async getContent(): Promise<Tab<Box>[]> {
    try {
     // console.log(`[${this.constructor.name}.getContent] itemId: ${this.itemId}`);

      // Use single itemId for this specific logical library
      const logicalLibraryIds = [this.itemId];

      // Create TabFactory for logical_library subsystem with single item
      const tabFactory = new TabFactory(
        ClassKey.TAPE,
        this.getHwType(),
        'logicallibrary',
        logicalLibraryIds
      );

      // Add capacity tabs using template method pattern
      this.addCapacityTabs(tabFactory);

      return tabFactory.getTabs();

    } catch (error) {
      console.error(`[${this.constructor.name}.getContent] Error creating capacity tabs for logical library ${this.itemId}:`, error);
      return [];
    }
  }

  /**
   * Template method for adding capacity tabs
   * Concrete implementations can override this to customize tab creation
   * @param tabFactory TabFactory instance to add tabs to
   */
  protected addCapacityTabs(tabFactory: TabFactory): void {

    // Capacity Total Tab - stacked area chart
    tabFactory.addTab("Capacity Total",
      { metric: "capacity_total", color: Color.metric.primary, default: MPDefault.LINE },
      "Capacity Total", undefined, false
    );

    // Compressed Capacity Total Tab - stacked area chart
    tabFactory.addTab("Compressed Capacity Total",
      { metric: "capacity_compressed_total", color: Color.metric.primary, default: MPDefault.LINE },
      "Compressed Capacity Total", undefined, false
    );
  }

  /**
   * Get the hardware type for this implementation
   * @returns HwTypeKey value
   */
  protected abstract getHwType(): HwTypeKey;

  /**
   * Get the display name for this hardware type
   * @returns Display name string
   */
  protected getHwTypeDisplayName(): string {
    return this.getHwType();
  }
}