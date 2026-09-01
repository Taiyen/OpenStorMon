// ============================================================================
// IMPORTS - Core & Common
// ============================================================================
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MenuItem } from '@xormon/common/menuResponse.dto';
import { Request } from 'express';
import { tapeGroupQuery } from './tapelibrary/utils/tapeGroupId';

// ============================================================================
// IMPORTS - TapeLibrary Base Classes
// ============================================================================
import { TapeLibraryRootFolder } from './tapelibrary/folders/TapeLibraryRootFolder';
import { AbstractTapeLibraryFolder } from './tapelibrary';

// ============================================================================
// IMPORTS - TapeLibrary Folders
// ============================================================================
import { TapeLibraryLogicalLibrariesFolder, TapeLibraryLogicalLibraryFolder, TapeLibraryDrivesFolder, TapeLibraryDriveItemsFolder } from './tapelibrary/folders/library/logical/TapeLibraryLogicalLibrariesFolder';
import { TapeLibraryRoboticAccessorsFolder } from './tapelibrary/folders/robotics/TapeLibraryRoboticAccessorsFolder';
import { TapeLibraryCartridgesFolder } from './tapelibrary/folders/cartridges/TapeLibraryCartridgesFolder';
import { TapeLibraryEventsFolder } from './tapelibrary/folders/events/TapeLibraryEventsFolder';
import { TapeLibrarySlotsFolder } from './tapelibrary/folders/slots/TapeLibrarySlotsFolder';
import { TapeLibraryLogicalLibrarySlotsFolder } from './tapelibrary/folders/slots/TapeLibraryLogicalLibrarySlotsFolder';

// ============================================================================
// IMPORTS - TS4300 Specific Pages
// ============================================================================
// Device Pages
import { Ibmts4300DevicecapacityPage as _Ibmts4300DevicecapacityPage } from './ibmts4300/pages/device/Ibmts4300DevicecapacityPage';
import { Ibmts4300DeviceconfigurationPage as _Ibmts4300DeviceconfigurationPage } from './ibmts4300/pages/device/Ibmts4300DeviceconfigurationPage';
import { Ibmts4300DevicehealthstatusPage as _Ibmts4300DevicehealthstatusPage } from './ibmts4300/pages/device/Ibmts4300DevicehealthstatusPage';
import { Ibmts4300DevicetopologyPage as _Ibmts4300DevicetopologyPage } from './ibmts4300/pages/device/Ibmts4300DevicetopologyPage';
import { Ibmts4300DeviceoverviewPage as _Ibmts4300DeviceoverviewPage } from './ibmts4300/pages/device/Ibmts4300DeviceoverviewPage';

// HwType Pages
import { Ibmts4300TopologyPage as _Ibmts4300TopologyPage } from './ibmts4300/pages/hwtype/Ibmts4300TopologyPage';

// Logical Library Pages
import { Ibmts4300LogicallibraryconfigurationPage as _Ibmts4300LogicallibraryconfigurationPage } from './ibmts4300/pages/logicallibrary/Ibmts4300LogicallibraryconfigurationPage';
import { Ibmts4300LogicallibrarycapacityPage as _Ibmts4300LogicallibrarycapacityPage } from './ibmts4300/pages/logicallibrary/Ibmts4300LogicallibrarycapacityPage';
import { Ibmts4300LogicallibrariescapacityPage as _Ibmts4300LogicallibrariescapacityPage } from './ibmts4300/pages/logicallibraries/Ibmts4300LogicallibrariescapacityPage';
import { Ibmts4300LogicallibrariesconfigurationPage as _Ibmts4300LogicallibrariesconfigurationPage } from './ibmts4300/pages/logicallibraries/Ibmts4300LogicallibrariesconfigurationPage';

// Drive Pages
import { Ibmts4300DrivesconfigurationPage as _Ibmts4300DrivesconfigurationPage } from './ibmts4300/pages/drives/Ibmts4300DrivesconfigurationPage';
import { Ibmts4300DrivesutilizationPage as _Ibmts4300DrivesutilizationPage } from './ibmts4300/pages/drives/Ibmts4300DrivesutilizationPage';
import { Ibmts4300DrivePage as _Ibmts4300DrivePage } from './ibmts4300/pages/drives/Ibmts4300DrivePage';
import { Ibmts4300DrivestotalsPage as _Ibmts4300DrivestotalsPage } from './ibmts4300/pages/drives/Ibmts4300DrivestotalsPage';

// Slots Pages
import { Ibmts4300SlotsConfigurationPage as _Ibmts4300SlotsConfigurationPage } from './ibmts4300/pages/slots/Ibmts4300SlotsConfigurationPage';
import { Ibmts4300LogicallibraryslotsPage as _Ibmts4300LogicallibraryslotsPage } from './ibmts4300/pages/slots/Ibmts4300LogicallibraryslotsPage';

// System Pages
import { Ibmts4300EventsallPage as _Ibmts4300EventsallPage } from './ibmts4300/pages/events/Ibmts4300EventsallPage';
import { Ibmts4300RoboticaccessorsconfigurationPage as _Ibmts4300RoboticaccessorsconfigurationPage } from './ibmts4300/pages/accessors/Ibmts4300RoboticaccessorsconfigurationPage';
import { Ibmts4300HealthstatusPage as _Ibmts4300HealthstatusPage } from './ibmts4300/pages/health/Ibmts4300HealthstatusPage';

// Cartridge Pages
import { Ibmts4300CartridgesConfigurationPage } from './ibmts4300/pages/cartridges/Ibmts4300CartridgesConfigurationPage';

// ============================================================================
// ROOT FOLDER CLASSES
// ============================================================================

export class Ibmts4300RootFolder extends TapeLibraryRootFolder {
  constructor(hwType?: string, subsystem?: string, itemId?: string, request?: any) {
    // Always use IBMTS4300 as hwType, ignore the passed hwType parameter
    super(HwTypeKey.IBMTS4300, subsystem, itemId, request);
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}

export class Ibmts4300LibraryFolder extends AbstractTapeLibraryFolder {
  public hwType: string = HwTypeKey.IBMTS4300;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = this.getCommonDeviceMenuItems();

    try {
      // Add Logical Libraries folder
      menuItems.push(
        this.createMenuFolder(
          'Logical Libraries',
          'library-logical-libraries',
          'logicallibrary',
          this.itemId,
          Ibmts4300LibrarylogicallibrariesFolder
        )
      );

      // Add system-wide folders
      menuItems.push(
        this.createMenuFolder(
          'Robotic Accessors',
          'robotic-accessors',
          'accessor',
          this.itemId,
          Ibmts4300RoboticaccessorsFolder
        ),
        this.createMenuFolder(
          'Cartridges',
          'cartridges',
          'cartridge',
          this.itemId,
          Ibmts4300CartridgesFolder
        ),
        this.createMenuFolder(
          'Slots',
          'slots',
          'slot',
          this.itemId,
          Ibmts4300SlotsFolder
        ),
        // this.createMenuFolder(
        //   'Events',
        //   'events',
        //   'events',
        //   this.itemId,
        //   Ibmts4300EventsFolder
        // )
      );
    } catch (error) {
      // console.error(`[Ibmts4300LibraryFolder.getChildren] Error loading TS4300 library ${this.itemId} structure:`, error);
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
// LOGICAL LIBRARY FOLDERS & CLASSES
// ============================================================================

export class Ibmts4300LibrarylogicallibrariesFolder extends TapeLibraryLogicalLibrariesFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  protected createLogicalLibraryFolder(): typeof TapeLibraryLogicalLibraryFolder {
    return Ibmts4300LogicallibraryFolder;
  }
}

export class Ibmts4300LogicallibraryFolder extends TapeLibraryLogicalLibraryFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  protected createDrivesFolder(): typeof TapeLibraryDrivesFolder {
    return Ibmts4300LogicallibrarydrivesFolder;
  }

  protected createCartridgesFolder(): typeof TapeLibraryCartridgesFolder {
    return Ibmts4300LogicallibrarycartridgesFolder;
  }
}

export class Ibmts4300LogicallibrarydrivesFolder extends TapeLibraryDrivesFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  protected createDriveItemsFolder(): typeof TapeLibraryDriveItemsFolder {
    return Ibmts4300DriveitemsFolder;
  }
}

export class Ibmts4300LogicallibrarycartridgesFolder extends TapeLibraryCartridgesFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id, true);
  }
}

// ============================================================================
// DRIVE FOLDERS & CLASSES
// ============================================================================

export class Ibmts4300DrivesFolder extends TapeLibraryDrivesFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  protected createDriveItemsFolder(): typeof TapeLibraryDriveItemsFolder {
    return Ibmts4300DriveitemsFolder;
  }
}

export class Ibmts4300DriveitemsFolder extends TapeLibraryDriveItemsFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

// ============================================================================
// SYSTEM FOLDERS (CARTRIDGES, EVENTS, ACCESSORS, SLOTS)
// ============================================================================

export class Ibmts4300CartridgesFolder extends TapeLibraryCartridgesFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

export class Ibmts4300LogicallibraryslotsFolder extends TapeLibraryLogicalLibrarySlotsFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

export class Ibmts4300RoboticaccessorsFolder extends TapeLibraryRoboticAccessorsFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

export class Ibmts4300SlotsFolder extends TapeLibrarySlotsFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

export class Ibmts4300EventsFolder extends TapeLibraryEventsFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

// ============================================================================
// PAGE EXPORTS - Device Pages
// ============================================================================
export const Ibmts4300DevicecapacityPage = _Ibmts4300DevicecapacityPage;
export const Ibmts4300DeviceconfigurationPage = _Ibmts4300DeviceconfigurationPage;
export const Ibmts4300DevicehealthstatusPage = _Ibmts4300DevicehealthstatusPage;
export const Ibmts4300DevicetopologyPage = _Ibmts4300DevicetopologyPage;
export const Ibmts4300DeviceoverviewPage = _Ibmts4300DeviceoverviewPage;

// ============================================================================
// PAGE EXPORTS - Logical Library Pages
// ============================================================================
export const Ibmts4300LogicallibraryconfigurationPage = _Ibmts4300LogicallibraryconfigurationPage;
export const Ibmts4300LogicallibrarycapacityPage = _Ibmts4300LogicallibrarycapacityPage;
export const Ibmts4300LogicallibrariescapacityPage = _Ibmts4300LogicallibrariescapacityPage;
export const Ibmts4300LogicallibrariesconfigurationPage = _Ibmts4300LogicallibrariesconfigurationPage;

// ============================================================================
// PAGE EXPORTS - Drive Pages
// ============================================================================
export const Ibmts4300DrivesconfigurationPage = _Ibmts4300DrivesconfigurationPage;
export const Ibmts4300DrivesutilizationPage = _Ibmts4300DrivesutilizationPage;
export const Ibmts4300DrivePage = _Ibmts4300DrivePage;
export const Ibmts4300DrivestotalsPage = _Ibmts4300DrivestotalsPage;

// ============================================================================
// PAGE EXPORTS - Cartridge Pages
// ============================================================================
export class Ibmts4300AllcartridgesconfigurationPage extends Ibmts4300CartridgesConfigurationPage {
  constructor(itemId: string, request: Request, parentId?: string) {
    super(itemId, request, parentId);
  }
}

// ============================================================================
// PAGE EXPORTS - Slots Pages
// ============================================================================
export const Ibmts4300SlotsconfigurationPage = _Ibmts4300SlotsConfigurationPage;
export const Ibmts4300LogicallibraryslotsPage = _Ibmts4300LogicallibraryslotsPage;

// ============================================================================
// PAGE EXPORTS - System Pages
// ============================================================================
export const Ibmts4300EventsallPage = _Ibmts4300EventsallPage;
export const Ibmts4300RoboticaccessorsconfigurationPage = _Ibmts4300RoboticaccessorsconfigurationPage;
export const Ibmts4300HealthstatusPage = _Ibmts4300HealthstatusPage;

// ============================================================================
// PAGE EXPORTS - HwType Pages
// ============================================================================
export const Ibmts4300TopologyPage = _Ibmts4300TopologyPage;