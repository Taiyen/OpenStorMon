import { TapeLibraryCartridgesBaseFolder } from './TapeLibraryCartridgesBaseFolder';
import { TapeLibraryCartridgeType } from '../../constants/types';

/**
 * Cleaning Cartridges Folder
 * Displays cleaning cartridges with links to configuration pages
 */
export class TapeLibraryCleaningCartridgesFolder extends TapeLibraryCartridgesBaseFolder {
  protected getCartridgeType(): TapeLibraryCartridgeType {
    return 'cleaning';
  }
}