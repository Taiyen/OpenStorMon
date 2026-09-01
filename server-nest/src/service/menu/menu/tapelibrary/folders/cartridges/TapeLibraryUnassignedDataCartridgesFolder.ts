import { MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { TapeLibrarySubsystemFolder } from '../../base/TapeLibrarySubsystemFolder';
import { TapeLibraryRepository } from '../../repositories/TapeLibraryRepository';
import { Request } from 'express';

export class TapeLibraryUnassignedDataCartridgesFolder extends TapeLibrarySubsystemFolder {
  protected repository: TapeLibraryRepository;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.subsystem = 'cartridges';
    this.repository = new TapeLibraryRepository();
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      // Unassigned data cartridges level pages
      new MenuLink('Configuration', `${this.hwType}/unassigned-data-cartridges-configuration?item_id=${this.itemId}${this.groupQuery()}`, 'configuration'),
    ];

    try {
      // Get all unassigned data cartridges for this system
      const cartridges = await this.repository.getCartridges();
      const unassignedCartridges = cartridges.filter(c =>
        c.type === 'data' && (!c.logicalLibraryId || c.logicalLibraryId === '')
      );

      // Group by media type for better organization
      const cartridgesByMediaType = unassignedCartridges.reduce((groups: any, cartridge: any) => {
        const mediaType = cartridge.mediaType || 'Unknown';
        if (!groups[mediaType]) {
          groups[mediaType] = [];
        }
        groups[mediaType].push(cartridge);
        return groups;
      }, {});

      // Add cartridges grouped by media type
      Object.entries(cartridgesByMediaType).forEach(([mediaType, cartridgeList]: [string, any]) => {
        if (cartridgeList.length > 0) {
          // Add media type group header
          menuItems.push(
            new MenuLink(
              `${mediaType} Media (${cartridgeList.length} cartridges)`,
              `${this.hwType}/unassigned-cartridges-by-media?media_type=${mediaType}`,
              'media'
            )
          );

          // Add individual cartridges under this media type
          cartridgeList.forEach((cartridge: any) => {
            const lifetimeStatus = this.getLifetimeStatus(cartridge.lifetimeRemaining);
            menuItems.push(
              new MenuLink(
                `  ${cartridge.barcode} (${lifetimeStatus})`,
                `${this.hwType}/unassigned-cartridge?item_id=${cartridge.cartridgeId}${this.groupQuery()}`,
                'cartridge'
              )
            );
          });
        }
      });

    } catch (error) {
      console.error(`[TapeLibraryUnassignedDataCartridgesFolder.getChildren] Error loading unassigned data cartridges:`, error);
    }

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }

  /**
   * Get lifetime status description for cartridge
   */
  private getLifetimeStatus(lifetimeRemaining: number | null): string {
    if (lifetimeRemaining === null || lifetimeRemaining === undefined) {
      return 'Unknown';
    }

    if (lifetimeRemaining > 75) {
      return 'Excellent';
    } else if (lifetimeRemaining > 50) {
      return 'Good';
    } else if (lifetimeRemaining > 25) {
      return 'Fair';
    } else {
      return 'Poor';
    }
  }
}