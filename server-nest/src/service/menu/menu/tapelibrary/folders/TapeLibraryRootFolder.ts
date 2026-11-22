import { UniversalGroupAbstractFolder } from '@menu/menu/AbstractMenu';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { MenuFolder, MenuLink, MenuItem } from '@dto/menuResponse.dto';
import { TapeLibraryRepository } from '../repositories/TapeLibraryRepository';
import { TapeLibraryFolder } from './library/TapeLibraryFolder';

export class TapeLibraryRootFolder extends UniversalGroupAbstractFolder {
  protected repository: TapeLibraryRepository;
  protected hwTypeKey: string;

  constructor(hwType?: string, subsystem?: string, itemId?: string, request?: any) {
    super(itemId, request);
    //console.log('[TapeLibraryRootFolder] hwType:', hwType, 'itemId:', itemId);

    // Handle null or undefined hwType - use the hwType parameter as hwTypeKey
    if (!hwType || typeof hwType !== 'string') {
      console.warn(`[TapeLibraryRootFolder] Invalid hwType: ${hwType}, using default ${HwTypeKey.IBMTS4300}`);
      hwType = HwTypeKey.IBMTS4300;
    }

    this.hwTypeKey = hwType;
    this.hwType = hwType;
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
    //console.log('[TapeLibraryRootFolder] Final hwTypeKey:', this.hwTypeKey);
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    try {
      // Get all libraries (main physical libraries)
      //console.log('[TapeLibraryRootFolder] hwTypeKey:', this.hwTypeKey);
      const libraries = await this.repository.findBySubsystem('device', '', this.hwTypeKey);
      //  console.log('[TapeLibraryRootFolder] libraries:', libraries);

      for (const library of libraries) {
        // Get the correct folder class based on hwType
        const folderClass = this.getLibraryFolderClass();

        menuItems.push(
          new MenuFolder(
            `${library.label}`,
            `${this.hwTypeKey}/library?ids=${library.item_id}`,
            this.hwTypeKey,
            'device',
            library.item_id,
            folderClass
          )
        );
      }

    } catch (error) {
      //console.error('[TapeLibraryRootFolder.getChildren] Error loading libraries:', error);
      // Add error indication menu item
      menuItems.push(
        new MenuLink('Error loading libraries', `${this.hwTypeKey}/error`, 'error')
      );
    }

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }

  /**
   * Get the correct library folder class based on hwType
   */
  protected getLibraryFolderClass(): any {
    switch (this.hwTypeKey) {
      case HwTypeKey.IBMTS2900:
        // Use require to avoid circular import issues
        const { Ibmts2900LibraryFolder } = require('../../Ibmts2900');
        return Ibmts2900LibraryFolder;
      case HwTypeKey.IBMTS3500:
        const { Ibmts3500LibraryFolder } = require('../../Ibmts3500');
        return Ibmts3500LibraryFolder;
      case HwTypeKey.IBMTS4300:
        const { Ibmts4300LibraryFolder } = require('../../Ibmts4300');
        return Ibmts4300LibraryFolder;
      case HwTypeKey.IBMTS4500:
        const { Ibmts4500LibraryFolder } = require('../../Ibmts4500');
        return Ibmts4500LibraryFolder;
      case HwTypeKey.QUANTUMSCALAR:
        const { QuantumscalarLibraryFolder } = require('../../QuantumScalar');
        return QuantumscalarLibraryFolder;
      case HwTypeKey.CYBERNETICSVTL:
        const { CyberneticsvtlLibraryFolder } = require('../../CyberneticsVtl');
        return CyberneticsvtlLibraryFolder;
      default:
        console.warn(`[TapeLibraryRootFolder] Unknown hwType: ${this.hwTypeKey}, using default TapeLibraryFolder`);
        return TapeLibraryFolder;
    }
  }
}