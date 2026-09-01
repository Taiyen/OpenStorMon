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
// IMPORTS - TS3500 Specific Pages
// ============================================================================
// Device Pages
import { Ibmts3500DeviceconfigurationPage as _Ibmts3500DeviceconfigurationPage } from './ibmts3500/pages/device/Ibmts3500DeviceconfigurationPage';
import { Ibmts3500DevicehealthstatusPage as _Ibmts3500DevicehealthstatusPage } from './ibmts3500/pages/device/Ibmts3500DevicehealthstatusPage';
import { Ibmts3500DeviceoverviewPage as _Ibmts3500DeviceoverviewPage } from './ibmts3500/pages/device/Ibmts3500DeviceoverviewPage';
import { Ibmts3500DevicetopologyPage as _Ibmts3500DevicetopologyPage } from './ibmts3500/pages/device/Ibmts3500DevicetopologyPage';

// Drive Pages
import { Ibmts3500DrivesconfigurationPage as _Ibmts3500DrivesconfigurationPage } from './ibmts3500/pages/drives/Ibmts3500DrivesconfigurationPage';
import { Ibmts3500DrivePage as _Ibmts3500DrivePage } from './ibmts3500/pages/drives/Ibmts3500DrivePage';
import { Ibmts3500DrivesutilizationPage as _Ibmts3500DrivesutilizationPage } from './ibmts3500/pages/drives/Ibmts3500DrivesutilizationPage';

// Ports Pages
import { Ibmts3500PortsconfigurationPage as _Ibmts3500PortsconfigurationPage } from './ibmts3500/pages/ports/Ibmts3500PortsconfigurationPage';

// ============================================================================
// ROOT FOLDER CLASSES
// ============================================================================

export class Ibmts3500RootFolder extends TapeLibraryRootFolder {
  constructor(hwType?: string, subsystem?: string, itemId?: string, request?: any) {
    // Always use IBMTS3500 as hwType
    super(HwTypeKey.IBMTS3500, subsystem, itemId, request);
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}

export class Ibmts3500LibraryFolder extends AbstractTapeLibraryFolder {
  public hwType: string = HwTypeKey.IBMTS3500;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    }

  /**
   * TS3500 device menu items
   */
  protected getCommonDeviceMenuItems(): MenuItem[] {
    return [
      this.createMenuLink('Summary', 'device-overview', 'overview'),
      this.createMenuLink('Configuration', 'device-configuration', 'configuration'),
      this.createMenuLink('Health Status', 'device-health-status', 'healthstatus'),
      this.createMenuLink('Topology', 'device-topology', 'topology'),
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
          Ibmts3500DrivesFolder
        )
      );

      // Add Ports folder (renamed from FC Ports)
      menuItems.push(
        this.createMenuFolder(
          'Ports',
          'ports',
          'fcport',
          this.itemId,
          Ibmts3500PortsFolder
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

export class Ibmts3500DrivesFolder extends TapeLibraryDrivesFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  protected createDriveItemsFolder(): typeof TapeLibraryDriveItemsFolder {
    return Ibmts3500DriveitemsFolder;
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      new MenuLink('Configuration', `${this.hwType}/drives-configuration?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'configuration'),
      new MenuLink('Utilization', `${this.hwType}/drives-utilization?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'utilization'),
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

export class Ibmts3500DriveitemsFolder extends TapeLibraryDriveItemsFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}


// ============================================================================
// PORTS FOLDER
// ============================================================================

export class Ibmts3500PortsFolder extends TapeLibrarySubsystemFolder {
  hwType = HwTypeKey.IBMTS3500;
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.subsystem = 'fcport';
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      new MenuLink('Configuration', `${this.hwType}/ports-configuration?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'configuration'),
    ];

    this.children = menuItems;
    return menuItems;
  }
}

// ============================================================================
// PAGE EXPORTS - Device Pages
// ============================================================================
export const Ibmts3500DeviceconfigurationPage = _Ibmts3500DeviceconfigurationPage;
export const Ibmts3500DevicehealthstatusPage = _Ibmts3500DevicehealthstatusPage;
export const Ibmts3500DeviceoverviewPage = _Ibmts3500DeviceoverviewPage;
export const Ibmts3500DevicetopologyPage = _Ibmts3500DevicetopologyPage;

// ============================================================================
// PAGE EXPORTS - Drive Pages
// ============================================================================
export const Ibmts3500DrivesconfigurationPage = _Ibmts3500DrivesconfigurationPage;
export const Ibmts3500DrivePage = _Ibmts3500DrivePage;
export const Ibmts3500DrivesutilizationPage = _Ibmts3500DrivesutilizationPage;

// ============================================================================
// PAGE EXPORTS - Ports Pages
// ============================================================================
export const Ibmts3500PortsconfigurationPage = _Ibmts3500PortsconfigurationPage;
