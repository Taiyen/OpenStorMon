import { TapeLibrarySectionPage } from './TapeLibrarySectionPage';
import { TapeLibraryMenuType } from '../constants/types';
import { TapeLibraryRepository } from '../repositories/TapeLibraryRepository';
import { Request } from 'express';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { TabFactory, MPDefault } from '../../TabFactory';
import { Color } from '@const/color.constants';
import { RootFolderResolver } from '../utils/RootFolderResolver';

/**
 * Abstract base class for Logical Libraries Capacity Pages (plural)
 * Provides common functionality for TS4300 and TS4500 capacity pages for all logical libraries
 * Concrete implementations should extend this class and set their specific hwType
 */
export abstract class AbstractLogicalLibrariesCapacityPage extends TapeLibrarySectionPage {
  protected repository: TapeLibraryRepository;
  public hwType: string;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CAPACITY, group_id);
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);

    // Set hwType from abstract method and initialize rootFolder
    this.hwType = this.getHwType();
    this.initializeRootFolder();
  }

  /**
   * Initialize the correct rootFolder based on hwType
   */
  protected initializeRootFolder(): void {
    RootFolderResolver.setRootFolder(this, this.hwType);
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
      //console.warn(`[${this.constructor.name}.getPageTitle] Could not load logical library info for ${this.itemId}:`, error);
      return `${this.getHwTypeDisplayName()} Logical Library Capacity - ${this.itemId}`;
    }
  }

  /**
   * Get content with capacity graphs for all logical libraries
   * @returns Promise with tabs containing capacity graphs
   */
  protected async getContent(): Promise<Tab<Box>[]> {
    try {
      const logicalLibraries = await this.repository.getLogicalLibraries(this.itemId);
      // Use all logical library IDs for this specific logical library
      const logicalLibraryIds = logicalLibraries.map(lib => lib.logicalLibraryId);

      // Create TabFactory for logical_libraries subsystem with all items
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
      undefined, undefined, true
    );

    // Compressed Capacity Total Tab - stacked area chart
    tabFactory.addTab("Compressed Capacity Total",
      { metric: "capacity_compressed_total", color: Color.metric.primary, default: MPDefault.LINE },
      undefined, undefined, true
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