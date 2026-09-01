import { UniversalGroupAbstractFolder } from '../../AbstractMenu';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MenuFolder, MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { TapeLibraryRepository } from '../repositories/TapeLibraryRepository';
import { Request } from 'express';
import { tapeGroupQuery } from '../utils/tapeGroupId';

/**
 * Abstract base class for all tape library folders
 * Provides common functionality for TS4300, TS4500 and future tape libraries
 */
export abstract class AbstractTapeLibraryFolder extends UniversalGroupAbstractFolder {
  public abstract hwType: string;
  protected repository: TapeLibraryRepository;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    //console.log('[AbstractTapeLibraryFolder] constructor');
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  protected groupQuery(): string {
    return tapeGroupQuery(this.group_id);
  }

  /**
   * Create a standard menu link for tape library operations
   */
  protected createMenuLink(label: string, operation: string, icon?: string): MenuLink {
    // Use the correct hwType for IBM TS4300
    const hwType = this.hwType || HwTypeKey.IBMTS4300;

    return new MenuLink(
      label,
      `${hwType}/${operation}?item_id=${this.itemId}${this.groupQuery()}`,
      icon || operation.toLowerCase().replace('-', '')
    );
  }

  /**
   * Create a standard menu folder for tape library components
   */
  protected createMenuFolder(label: string, path: string, subsystem: string, itemId: string, folderClass: any): MenuFolder {
    //console.log('[AbstractTapeLibraryFolder.createMenuFolder] hwType:', this.hwType);
    const hwType = this.hwType || HwTypeKey.IBMTS4300;

    return new MenuFolder(
      label,
      `${hwType}/${path}?ids=${itemId}${this.groupQuery()}`,
      hwType,
      subsystem,
      itemId,
      folderClass
    );
  }

  /**
   * Get common device-level menu items
   */
  protected getCommonDeviceMenuItems(): MenuItem[] {
    return [
      this.createMenuLink('Summary', 'device-overview', 'overview'),
      this.createMenuLink('Configuration', 'device-configuration', 'configuration'),
      this.createMenuLink('Capacity', 'device-capacity', 'capacity'),
      this.createMenuLink('Health Status', 'device-health-status', 'healthstatus'),
      this.createMenuLink('Topology', 'device-topology', 'topology'),
    ];
  }

  /**
   * Get common logical library menu items
   */
  protected getCommonLogicalLibraryMenuItems(): MenuItem[] {
    return [
      this.createMenuLink('Configuration', 'logical-library-configuration', 'configuration'),
      this.createMenuLink('Capacity', 'logical-library-capacity', 'capacity'),
      this.createMenuLink('Health Status', 'logical-library-health-status', 'healthstatus'),
    ];
  }

  /**
   * Get common drive menu items
   */
  protected getCommonDriveMenuItems(): MenuItem[] {
    return [
      this.createMenuLink('Configuration', 'drives-configuration', 'configuration'),
      this.createMenuLink('Utilization', 'drives-utilization', 'utilization'),
      this.createMenuLink('Performance', 'drives-performance', 'performance'),
      this.createMenuLink('Health Status', 'drives-health-status', 'healthstatus'),
    ];
  }

  /**
   * Handle errors in menu generation
   */
  protected handleMenuError(error: any, context: string): void {
    console.error(`[${this.constructor.name}.${context}] Error loading structure for ${this.itemId}:`, error);
  }
}