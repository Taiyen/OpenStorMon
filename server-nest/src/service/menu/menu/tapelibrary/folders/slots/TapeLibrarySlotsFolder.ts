import { TapeLibrarySlotsBaseFolder } from './TapeLibrarySlotsBaseFolder';

/**
 * All Slots Folder
 * Displays all slots with links to configuration pages
 */
export class TapeLibrarySlotsFolder extends TapeLibrarySlotsBaseFolder {
  protected getSlotType(): string {
    return 'all';
  }
}