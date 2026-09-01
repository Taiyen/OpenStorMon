import { TapeLibrarySlotsBaseFolder } from './TapeLibrarySlotsBaseFolder';

/**
 * Logical Library Slots Folder
 * Displays slots assigned to a logical library with links to configuration pages
 */
export class TapeLibraryLogicalLibrarySlotsFolder extends TapeLibrarySlotsBaseFolder {
  protected getSlotType(): string {
    return 'logical_library';
  }
}