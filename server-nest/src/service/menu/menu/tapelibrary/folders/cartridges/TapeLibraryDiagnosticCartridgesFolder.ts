import { TapeLibraryCartridgesBaseFolder } from './TapeLibraryCartridgesBaseFolder';
import { TapeLibraryCartridgeType } from '../../constants/types';

/**
 * Diagnostic Cartridges Folder
 * Displays diagnostic cartridges with links to configuration pages
 */
export class TapeLibraryDiagnosticCartridgesFolder extends TapeLibraryCartridgesBaseFolder {
  protected getCartridgeType(): TapeLibraryCartridgeType {
    return 'diagnostic';
  }
}