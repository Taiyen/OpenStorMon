import { TapeLibraryCartridgesBaseFolder } from './TapeLibraryCartridgesBaseFolder';
import { TapeLibraryCartridgeType } from '../../constants/types';

/**
 * Unassigned Cartridges Folder
 * Displays unassigned cartridges with links to configuration pages
 */
export class TapeLibraryUnassignedCartridgesFolder extends TapeLibraryCartridgesBaseFolder {
  protected getCartridgeType(): TapeLibraryCartridgeType {
    return 'unassigned';
  }
}