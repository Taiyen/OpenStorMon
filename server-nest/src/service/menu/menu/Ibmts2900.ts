// ============================================================================
// IMPORTS - Core & Common
// ============================================================================
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MenuItem, MenuLink, MenuFolder } from '@xormon/common/menuResponse.dto';
import { Request } from 'express';
import { tapeGroupQuery } from './tapelibrary/utils/tapeGroupId';

// ============================================================================
// IMPORTS - TapeLibrary Base Classes
// ============================================================================
import { TapeLibraryRootFolder } from './tapelibrary/folders/TapeLibraryRootFolder';
import { AbstractTapeLibraryFolder } from './tapelibrary';
import { TapeLibrarySubsystemFolder } from './tapelibrary/base/TapeLibrarySubsystemFolder';

// ============================================================================
// IMPORTS - TapeLibrary Folders
// ============================================================================
import { TapeLibraryDrivesFolder, TapeLibraryDriveItemsFolder } from './tapelibrary/folders/library/logical/TapeLibraryLogicalLibrariesFolder';

// ============================================================================
// IMPORTS - TS2900 Specific Pages
// ============================================================================
// Device Pages
import { Ibmts2900DeviceconfigurationPage as _Ibmts2900DeviceconfigurationPage } from './ibmts2900/pages/device/Ibmts2900DeviceconfigurationPage';
import { Ibmts2900DevicehealthstatusPage as _Ibmts2900DevicehealthstatusPage } from './ibmts2900/pages/device/Ibmts2900DevicehealthstatusPage';
import { Ibmts2900DeviceoverviewPage as _Ibmts2900DeviceoverviewPage } from './ibmts2900/pages/device/Ibmts2900DeviceoverviewPage';

// Drive Pages
import { Ibmts2900DrivesconfigurationPage as _Ibmts2900DrivesconfigurationPage } from './ibmts2900/pages/drives/Ibmts2900DrivesconfigurationPage';
import { Ibmts2900DrivePage as _Ibmts2900DrivePage } from './ibmts2900/pages/drives/Ibmts2900DrivePage';

// Slots Pages
import { Ibmts2900SlotsConfigurationPage as _Ibmts2900SlotsConfigurationPage } from './ibmts2900/pages/slots/Ibmts2900SlotsConfigurationPage';

// System Pages
import { Ibmts2900HealthstatusPage as _Ibmts2900HealthstatusPage } from './ibmts2900/pages/health/Ibmts2900HealthstatusPage';

// ============================================================================
// ROOT FOLDER CLASSES
// ============================================================================

export class Ibmts2900RootFolder extends TapeLibraryRootFolder {
  constructor(hwType?: string, subsystem?: string, itemId?: string, request?: any) {
    // Always use IBMTS2900 as hwType, ignore the passed hwType parameter
    super(HwTypeKey.IBMTS2900, subsystem, itemId, request);
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}

export class Ibmts2900LibraryFolder extends AbstractTapeLibraryFolder {
  public hwType: string = HwTypeKey.IBMTS2900;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    }

  /**
   * Override to exclude Capacity and Topology from TS2900 device menu
   */
  protected getCommonDeviceMenuItems(): MenuItem[] {
    return [
      this.createMenuLink('Summary', 'device-overview', 'overview'),
      this.createMenuLink('Configuration', 'device-configuration', 'configuration'),
      this.createMenuLink('Health Status', 'device-health-status', 'healthstatus'),
    ];
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = this.getCommonDeviceMenuItems();

    try {
      // Add Drives folder
      menuItems.push(
        this.createMenuFolder(
          'Drives',
          'drives',
          'drive',
          this.itemId,
          Ibmts2900DrivesFolder
        )
      );

      // Add Slots folder
      menuItems.push(
        this.createMenuFolder(
          'Slots',
          'slots',
          'slot',
          this.itemId,
          Ibmts2900SlotsFolder
        )
      );
    } catch (error) {
      this.handleMenuError(error, 'getChildren');
    }

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}

// ============================================================================
// DRIVE FOLDERS & CLASSES
// ============================================================================

export class Ibmts2900DrivesFolder extends TapeLibraryDrivesFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  protected createDriveItemsFolder(): typeof TapeLibraryDriveItemsFolder {
    return Ibmts2900DriveitemsFolder;
  }

  /**
   * Override to exclude Utilization and Totals from TS2900 drives menu
   */
  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      new MenuLink('Configuration', `${this.hwType}/drives-configuration?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'configuration')
    ];

    // Add Items folder for individual drives
    menuItems.push(
      new MenuFolder(
        'Items',
        `${this.hwType}/drive-items?ids=${this.itemId}${tapeGroupQuery(this.group_id)}`,
        this.hwType,
        'drive-items',
        this.itemId,
        this.createDriveItemsFolder()
      )
    );

    this.children = menuItems;
    return menuItems;
  }
}

export class Ibmts2900DriveitemsFolder extends TapeLibraryDriveItemsFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

// ============================================================================
// SLOTS FOLDER
// ============================================================================

export class Ibmts2900SlotsFolder extends TapeLibrarySubsystemFolder {
  hwType = HwTypeKey.IBMTS2900;
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.subsystem = 'slot';
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      new MenuLink('Configuration', `${this.hwType}/slots-configuration?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'configuration'),
    ];

    this.children = menuItems;
    return menuItems;
  }
}

// ============================================================================
// PAGE EXPORTS - Device Pages
// ============================================================================
export const Ibmts2900DeviceconfigurationPage = _Ibmts2900DeviceconfigurationPage;
export const Ibmts2900DevicehealthstatusPage = _Ibmts2900DevicehealthstatusPage;
export const Ibmts2900DeviceoverviewPage = _Ibmts2900DeviceoverviewPage;

// ============================================================================
// PAGE EXPORTS - Drive Pages
// ============================================================================
export const Ibmts2900DrivesconfigurationPage = _Ibmts2900DrivesconfigurationPage;
export const Ibmts2900DrivePage = _Ibmts2900DrivePage;

// ============================================================================
// PAGE EXPORTS - Slots Pages
// ============================================================================
export const Ibmts2900SlotsconfigurationPage = _Ibmts2900SlotsConfigurationPage;

// ============================================================================
// PAGE EXPORTS - System Pages
// ============================================================================
export const Ibmts2900HealthstatusPage = _Ibmts2900HealthstatusPage;
