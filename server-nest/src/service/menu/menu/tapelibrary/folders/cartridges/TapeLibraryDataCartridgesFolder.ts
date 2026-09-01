import { TapeLibraryCartridgesBaseFolder } from './TapeLibraryCartridgesBaseFolder';
import { TapeLibraryCartridgeType } from '../../constants/types';

/**
 * Data Cartridges Folder
 * Displays data cartridges with links to configuration pages
 */
export class TapeLibraryDataCartridgesFolder extends TapeLibraryCartridgesBaseFolder {
  protected getCartridgeType(): TapeLibraryCartridgeType {
    return 'data';
  }
}