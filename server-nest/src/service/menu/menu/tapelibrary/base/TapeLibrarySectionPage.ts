import { TapeLibraryPage } from './TapeLibraryPage';
import { TapeLibraryMenuType } from '../constants/types';
import { Request } from 'express';

export abstract class TapeLibrarySectionPage extends TapeLibraryPage {
  protected sectionType: TapeLibraryMenuType;

  constructor(itemId: string, request: Request, sectionType: TapeLibraryMenuType = TapeLibraryMenuType.CONFIGURATION, group_id?: string) {
    super(itemId, request, group_id);
    this.sectionType = sectionType;
  }

  /**
   * Get the section title based on the section type
   */
  protected getSectionTitle(): string {
    const titleMap: Partial<Record<TapeLibraryMenuType, string>> = {
      [TapeLibraryMenuType.CONFIGURATION]: 'Configuration',
      [TapeLibraryMenuType.HEALTH_STATUS]: 'Health Status',
      [TapeLibraryMenuType.UTILIZATION]: 'Utilization',
      [TapeLibraryMenuType.CAPACITY]: 'Capacity',
      [TapeLibraryMenuType.EVENTS]: 'Events',
      [TapeLibraryMenuType.FRAMES]: 'Frames',
      [TapeLibraryMenuType.CARTRIDGES]: 'Cartridges',
      [TapeLibraryMenuType.TOPOLOGY]: 'Topology',
      [TapeLibraryMenuType.CARTRIDGES_CLEANING]: 'Cartridges - Cleaning',
      [TapeLibraryMenuType.CARTRIDGES_DATA]: 'Cartridges - Data',
      [TapeLibraryMenuType.CARTRIDGES_UNASSIGNED]: 'Cartridges - Unassigned'
    };

    return titleMap[this.sectionType] || 'Configuration';
  }
}