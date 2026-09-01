import { TapeLibraryCartridgesBaseFolder } from './TapeLibraryCartridgesBaseFolder';
import { TapeLibraryCartridgeType } from '../../constants/types';

/**
 * Logical Library Slots Folder
 * Displays slots assigned to a logical library with links to configuration pages
 */
export class TapeLibraryCartridgesFolder extends TapeLibraryCartridgesBaseFolder {
  protected getCartridgeType(): TapeLibraryCartridgeType {
    return 'all';
  }
}