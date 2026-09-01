import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { TapeLibrarySubsystemFolder } from '../../base/TapeLibrarySubsystemFolder';
import { TapeLibraryRepository } from '../../repositories/TapeLibraryRepository';
import { Request } from 'express';

const HWTYPE = HwTypeKey.IBMTS4300; // Will be overridden by specific implementations

export class TapeLibraryAssignedDataCartridgesFolder extends TapeLibrarySubsystemFolder {
  protected repository: TapeLibraryRepository;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.subsystem = 'cartridges';
    this.repository = new TapeLibraryRepository();
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      // Assigned data cartridges level pages
      new MenuLink('Configuration', `${this.hwType}/assigned-data-cartridges-configuration`, 'configuration'),
      new MenuLink('Health Status', `${this.hwType}/assigned-data-cartridges-health-status`, 'healthstatus'),
      new MenuLink('Utilization', `${this.hwType}/assigned-data-cartridges-utilization`, 'utilization'),
    ];

    try {
      // Get all assigned data cartridges for this system
      const cartridges = await this.repository.getCartridges();
      const assignedCartridges = cartridges.filter(c =>
        c.type === 'data' && c.logicalLibraryId && c.logicalLibraryId !== ''
      );

      // Group by logical library for better organization
      const cartridgesByLibrary = assignedCartridges.reduce((groups: any, cartridge: any) => {
        const libraryId = cartridge.logicalLibraryId || 'Unknown';
        if (!groups[libraryId]) {
          groups[libraryId] = [];
        }
        groups[libraryId].push(cartridge);
        return groups;
      }, {});

      // Add cartridges grouped by logical library
      Object.entries(cartridgesByLibrary).forEach(([libraryId, cartridgeList]: [string, any]) => {
        if (cartridgeList.length > 0) {
          // Add logical library group header (could be a folder in future)
          menuItems.push(
            new MenuLink(
              `Logical Library: ${libraryId} (${cartridgeList.length} cartridges)`,
              `${this.hwType}/assigned-cartridges-by-library?library_id=${libraryId}`,
              'library'
            )
          );

          // Add individual cartridges under this library
          cartridgeList.forEach((cartridge: any) => {
            menuItems.push(
              new MenuLink(
                `  ${cartridge.barcode}`,
                `${this.hwType}/assigned-cartridge?item_id=${cartridge.cartridgeId}${this.groupQuery()}`,
                'cartridge'
              )
            );
          });
        }
      });

    } catch (error) {
      console.error(`[TapeLibraryAssignedDataCartridgesFolder.getChildren] Error loading assigned data cartridges:`, error);
    }

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}