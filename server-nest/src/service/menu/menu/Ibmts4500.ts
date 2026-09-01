// ============================================================================
// IMPORTS - Core & Common
// ============================================================================
import { AbstractFolder, UniversalGroupAbstractFolder } from './AbstractMenu';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MenuFolder, MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { Tab, Box, SummaryBox, TextBox } from '@xormon/common/pageResponse.dto';
import { Request } from 'express';
import { tapeGroupQuery } from './tapelibrary/utils/tapeGroupId';
import { Table } from '@xormon/service/menu/menu/Table';

// ============================================================================
// IMPORTS - TapeLibrary Base Classes
// ============================================================================
import { TapeLibraryRepository } from './tapelibrary/repositories/TapeLibraryRepository';
import { TapeLibraryRootFolder } from './tapelibrary/folders/TapeLibraryRootFolder';
import { TapeLibrarySubsystemFolder } from './tapelibrary/base/TapeLibrarySubsystemFolder';
import { TapeLibraryCartridgesBasePage } from './tapelibrary/base/TapeLibraryCartridgesBasePage';

// ============================================================================
// IMPORTS - TapeLibrary Folders
// ============================================================================
import { TapeLibraryFramesFolder } from './tapelibrary/folders/library/frames/TapeLibraryFramesFolder';
import { TapeLibraryFrameFolder } from './tapelibrary/folders/library/frames/TapeLibraryFrameFolder';
import { TapeLibraryFrameSlotsFolder } from './tapelibrary/folders/library/frames/slots/TapeLibraryFrameSlotsFolder';
import { TapeLibraryFrameIOStationsFolder } from './tapelibrary/folders/library/frames/iostations/TapeLibraryFrameIOStationsFolder';
import { TapeLibraryFramePowerSuppliesFolder } from './tapelibrary/folders/library/frames/powersupplies/TapeLibraryFramePowerSuppliesFolder';
import { TapeLibraryFrameEthernetPortsFolder } from './tapelibrary/folders/library/frames/ethernetports/TapeLibraryFrameEthernetPortsFolder';
import { TapeLibraryLogicalLibrariesFolder, TapeLibraryLogicalLibraryFolder, TapeLibraryDrivesFolder, TapeLibraryDriveItemsFolder } from './tapelibrary/folders/library/logical/TapeLibraryLogicalLibrariesFolder';
import { TapeLibraryCartridgesFolder } from './tapelibrary/folders/cartridges/TapeLibraryCartridgesFolder';
import { TapeLibraryCleaningCartridgesFolder } from './tapelibrary/folders/cartridges/TapeLibraryCleaningCartridgesFolder';
import { TapeLibraryDiagnosticCartridgesFolder } from './tapelibrary/folders/cartridges/TapeLibraryDiagnosticCartridgesFolder';
import { TapeLibraryUnassignedDataCartridgesFolder } from './tapelibrary/folders/cartridges/TapeLibraryUnassignedDataCartridgesFolder';
import { TapeLibraryRoboticAccessorsFolder } from './tapelibrary/folders/robotics/TapeLibraryRoboticAccessorsFolder';
import { TapeLibraryEventsFolder } from './tapelibrary/folders/events/TapeLibraryEventsFolder';

// ============================================================================
// IMPORTS - TapeLibrary Pages
// ============================================================================
import { TapeLibraryHealthStatusPage } from './tapelibrary/pages/library/TapeLibraryHealthStatusPage';
import { TapeLibraryAssignedDataCartridgesPage } from './tapelibrary/pages/cartridges/TapeLibraryAssignedDataCartridgesPage';

// ============================================================================
// IMPORTS - TS4500 Specific Pages
// ============================================================================
// Device Pages
import { Ibmts4500DeviceconfigurationPage as _Ibmts4500DeviceconfigurationPage } from './ibmts4500/pages/device/Ibmts4500DeviceconfigurationPage';
import { Ibmts4500DevicehealthstatusPage as _Ibmts4500DevicehealthstatusPage } from './ibmts4500/pages/device/Ibmts4500DevicehealthstatusPage';
import { Ibmts4500DevicecapacityPage as _Ibmts4500DevicecapacityPage } from './ibmts4500/pages/device/Ibmts4500DevicecapacityPage';
import { Ibmts4500DevicetotalsPage as _Ibmts4500DevicetotalsPage } from './ibmts4500/pages/device/Ibmts4500DevicetotalsPage';
import { Ibmts4500DeviceoverviewPage as _Ibmts4500DeviceoverviewPage } from './ibmts4500/pages/device/Ibmts4500DeviceoverviewPage';
import { Ibmts4500DevicetopologyPage as _Ibmts4500DevicetopologyPage } from './ibmts4500/pages/device/Ibmts4500DevicetopologyPage';

// HwType Pages
import { Ibmts4500TopologyPage as _Ibmts4500TopologyPage } from './ibmts4500/pages/hwtype/Ibmts4500TopologyPage';

// Logical Library Pages
import { Ibmts4500LogicallibrarycapacityPage as _Ibmts4500LogicallibrarycapacityPage } from './ibmts4500/pages/logicallibrary/Ibmts4500LogicallibrarycapacityPage';
import { Ibmts4500LogicallibraryconfigurationPage as _Ibmts4500LogicallibraryconfigurationPage } from './ibmts4500/pages/logicallibrary/Ibmts4500LogicallibraryconfigurationPage';
import { Ibmts4500LogicallibraryoverviewPage as _Ibmts4500LogicallibraryoverviewPage } from './ibmts4500/pages/logicallibrary/Ibmts4500LogicallibraryoverviewPage';
import { Ibmts4500LogicallibrariescapacityPage as _Ibmts4500LogicallibrariescapacityPage } from './ibmts4500/pages/logicallibraries/Ibmts4500LogicallibrariescapacityPage';
import { Ibmts4500LogicallibrariesoverviewPage as _Ibmts4500LogicallibrariesoverviewPage } from './ibmts4500/pages/logicallibraries/Ibmts4500LogicallibrariesoverviewPage';
import { Ibmts4500LogicallibrariesconfigurationPage as _Ibmts4500LogicallibrariesconfigurationPage } from './ibmts4500/pages/logicallibraries/Ibmts4500LogicallibrariesconfigurationPage';

// Drive Pages
import { Ibmts4500DrivesconfigurationPage as _Ibmts4500DrivesconfigurationPage } from './ibmts4500/pages/drives/Ibmts4500DrivesconfigurationPage';
import { Ibmts4500DrivesutilizationPage as _Ibmts4500DrivesutilizationPage } from './ibmts4500/pages/drives/Ibmts4500DrivesutilizationPage';
import { Ibmts4500DrivestotalsPage as _Ibmts4500DrivestotalsPage } from './ibmts4500/pages/drives/Ibmts4500DrivestotalsPage';
import { Ibmts4500DrivePage as _Ibmts4500DrivePage } from './ibmts4500/pages/drives/Ibmts4500DrivePage';

// Port Pages
import { Ibmts4500FcportsconfigurationPage as _Ibmts4500FcportsconfigurationPage } from './ibmts4500/pages/fcports/Ibmts4500FcportsconfigurationPage';
import { Ibmts4500SasportsconfigurationPage as _Ibmts4500SasportsconfigurationPage } from './ibmts4500/pages/sasports/Ibmts4500SasportsconfigurationPage';

// Frame Pages
import { Ibmts4500FramesconfigurationPage as _Ibmts4500FramesconfigurationPage, Ibmts4500FrameconfigurationPage as _Ibmts4500FrameconfigurationPage } from './ibmts4500/pages/frames';
import { Ibmts4500FrameSlotsConfigurationPage as _Ibmts4500FrameSlotsConfigurationPage } from './ibmts4500/pages/frames/slots/Ibmts4500FrameSlotsConfigurationPage';
import { Ibmts4500FrameIOStationsConfigurationPage as _Ibmts4500FrameIOStationsConfigurationPage } from './ibmts4500/pages/frames/iostations/Ibmts4500FrameIOStationsConfigurationPage';
import { Ibmts4500FramePowerSuppliesConfigurationPage as _Ibmts4500FramePowerSuppliesConfigurationPage } from './ibmts4500/pages/frames/powersupplies/Ibmts4500FramePowerSuppliesConfigurationPage';
import { Ibmts4500FrameEthernetPortsConfigurationPage as _Ibmts4500FrameEthernetPortsConfigurationPage } from './ibmts4500/pages/frames/ethernetports/Ibmts4500FrameEthernetPortsConfigurationPage';

// System Pages
import { Ibmts4500EventsallPage as _Ibmts4500EventsallPage } from './ibmts4500/pages/events/Ibmts4500EventsallPage';
import { Ibmts4500HealthstatusPage as _Ibmts4500HealthstatusPage } from './ibmts4500/pages/hwtype/Ibmts4500HealthstatusPage';
import { Ibmts4500RoboticaccessorsconfigurationPage as _Ibmts4500RoboticaccessorsconfigurationPage } from './ibmts4500/pages/accessors/Ibmts4500RoboticaccessorsconfigurationPage';

// Cartridge Pages
import { Ibmts4500CartridgesConfigurationPage } from './ibmts4500/pages/cartridges/Ibmts4500CartridgesConfigurationPage';

// ============================================================================
// ROOT FOLDER CLASSES
// ============================================================================

export class Ibmts4500RootFolder extends TapeLibraryRootFolder {
  constructor(hwType?: string, subsystem?: string, itemId?: string, request?: any) {
    // Always use IBMTS4500 as hwType, ignore the passed hwType parameter
    super(HwTypeKey.IBMTS4500, subsystem, itemId, request);
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}

export class Ibmts4500LibraryFolder extends UniversalGroupAbstractFolder {
  hwType: string;
  protected repository: TapeLibraryRepository;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.hwType = HwTypeKey.IBMTS4500;
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      // Library level pages specific to TS4500
      new MenuLink('Summary', `${HwTypeKey.IBMTS4500}/device-overview?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'overview', this.itemId),
      new MenuLink('Configuration', `${HwTypeKey.IBMTS4500}/device-configuration?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'configuration'),
      new MenuLink('Health Status', `${HwTypeKey.IBMTS4500}/device-health-status?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'healthstatus'),
      new MenuLink('Capacity', `${HwTypeKey.IBMTS4500}/device-capacity?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'capacity'),
      new MenuLink('Totals', `${HwTypeKey.IBMTS4500}/device-totals?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'totals'),
      new MenuLink('Topology', `${HwTypeKey.IBMTS4500}/device-topology?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'topology'),
    ];

    try {
      // Add Frames folder for TS4500 - supports multiple frames
      menuItems.push(
        new MenuFolder(
          'Frames',
          `${HwTypeKey.IBMTS4500}/library-frames?ids=${this.itemId}${tapeGroupQuery(this.group_id)}`,
          HwTypeKey.IBMTS4500,
          'frame',
          this.itemId,
          Ibmts4500LibraryframesFolder
        )
      );

      // Add Logical Libraries folder for TS4500
      menuItems.push(
        new MenuFolder(
          'Logical Libraries',
          `${HwTypeKey.IBMTS4500}/library-logical-libraries?ids=${this.itemId}${tapeGroupQuery(this.group_id)}`,
          HwTypeKey.IBMTS4500,
          'logicallibrary',
          this.itemId,
          Ibmts4500LibrarylogicallibrariesFolder
        )
      );

      // Add static system-wide folders specific to TS4500
      menuItems.push(
        new MenuFolder(
          'Robotic Accessors',
          `${HwTypeKey.IBMTS4500}/robotic-accessors?ids=${this.itemId}${tapeGroupQuery(this.group_id)}`,
          HwTypeKey.IBMTS4500,
          'accessor',
          this.itemId,
          Ibmts4500RoboticaccessorsFolder
        ),
        new MenuFolder(
          'Cartridges',
          `${HwTypeKey.IBMTS4500}/cartridges?ids=${this.itemId}${tapeGroupQuery(this.group_id)}`,
          HwTypeKey.IBMTS4500,
          'cartridge',
          this.itemId,
          Ibmts4500CartridgesFolder
        ),
        // new MenuFolder(
        //   'Events',
        //   `${HwTypeKey.IBMTS4500}/events?ids=${this.itemId}${tapeGroupQuery(this.group_id)}`,
        //   HwTypeKey.IBMTS4500,
        //   'events',
        //   this.itemId,
        //   Ibmts4500EventsFolder
        // )
      );
    } catch (error) {
      // console.error(`[Ibmts4500LibraryFolder.getChildren] Error loading TS4500 library ${this.itemId} structure:`, error);
    }

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}

// ============================================================================
// FRAME RELATED FOLDERS & CLASSES
// ============================================================================

export class Ibmts4500LibraryframesFolder extends TapeLibraryFramesFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      // Frames level pages - aggregate data for all frames
      new MenuLink('Configuration', `${this.hwType}/frames-configuration?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'configuration'),
    ];

    try {
      // Get all frames for this library
      const frames = await this.repository.getFrames(this.itemId || '');

      // compare frames ascending by position
      frames.sort((a, b) => a.position.localeCompare(b.position));

      for (const frame of frames) {
        menuItems.push(
          new MenuFolder(
            `${frame.position}`,
            `${this.hwType}/frame?ids=${frame.frameId}${tapeGroupQuery(this.group_id)}`,
            this.hwType,
            'frame',
            frame.frameId,
            Ibmts4500FrameFolder  // Use TS4500 specific frame folder!
          )
        );
      }

    } catch (error) {
      // console.error(`[Ibmts4500LibraryframesFolder.getChildren] Error loading frames for library ${this.parentId}:`, error);
    }

    this.children = menuItems;
    return menuItems;
  }
}

export class Ibmts4500FrameFolder extends TapeLibraryFrameFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      // Frame level pages - include parent_id parameter if available
      new MenuLink('Configuration', `${this.hwType}/frame-configuration?item_id=${this.itemId}${this.parentId ? `&parent_id=${this.parentId}` : ''}${tapeGroupQuery(this.group_id)}`, 'configuration'),
    ];

    try {
      // Add component folders for this frame - using TS4500 specific classes
      menuItems.push(
        new MenuFolder(
          'Slots',
          `${this.hwType}/frame-slots?ids=${this.itemId}${this.parentId ? `&parent_id=${this.parentId}` : ''}${tapeGroupQuery(this.group_id)}`,
          this.hwType,
          'slots',
          this.itemId,
          Ibmts4500FrameslotsFolder
        ),
        new MenuFolder(
          'I/O Stations',
          `${this.hwType}/frame-iostations?ids=${this.itemId}${tapeGroupQuery(this.group_id)}`,
          this.hwType,
          'ioStations',
          this.itemId,
          Ibmts4500FrameiostationsFolder
        ),
        new MenuFolder(
          'Power Supplies',
          `${this.hwType}/frame-powersupplies?ids=${this.itemId}${tapeGroupQuery(this.group_id)}`,
          this.hwType,
          'powerSupplies',
          this.itemId,
          Ibmts4500FramepowersuppliesFolder
        ),
        new MenuFolder(
          'Ethernet Ports',
          `${this.hwType}/frame-ethernetports?ids=${this.itemId}${tapeGroupQuery(this.group_id)}`,
          this.hwType,
          'ethernetPorts',
          this.itemId,
          Ibmts4500FrameethernetportsFolder
        )
      );
    } catch (error) {
      // console.error(`[Ibmts4500FrameFolder.getChildren] Error loading frame ${this.itemId} structure:`, error);
    }

    this.children = menuItems;
    return menuItems;
  }
}

export class Ibmts4500FrameslotsFolder extends TapeLibraryFrameSlotsFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

export class Ibmts4500FrameiostationsFolder extends TapeLibraryFrameIOStationsFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

export class Ibmts4500FramepowersuppliesFolder extends TapeLibraryFramePowerSuppliesFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

export class Ibmts4500FrameethernetportsFolder extends TapeLibraryFrameEthernetPortsFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

// ============================================================================
// LOGICAL LIBRARY FOLDERS & CLASSES
// ============================================================================

export class Ibmts4500LibrarylogicallibrariesFolder extends TapeLibraryLogicalLibrariesFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  protected createLogicalLibraryFolder(): typeof TapeLibraryLogicalLibraryFolder {
    return Ibmts4500LogicallibraryFolder;
  }
}

export class Ibmts4500LogicallibraryFolder extends TapeLibraryLogicalLibraryFolder {
  constructor(itemId?: string, request?: any, group_id?: string) {
    super(itemId, request, group_id);
  }

  protected createDrivesFolder(): typeof TapeLibraryDrivesFolder {
    return Ibmts4500LogicallibrarydrivesFolder;
  }

  protected createCartridgesFolder(): typeof TapeLibraryCartridgesFolder {
    return Ibmts4500LogicallibrarycartridgesFolder;
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      // Logical library level pages
      //new MenuLink('Summary', `${this.hwType}/logicallibrary-overview?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'overview'),
      new MenuLink('Configuration', `${this.hwType}/logical-library-configuration?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'configuration'),
      new MenuLink('Capacity', `${this.hwType}/logical-library-capacity?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'capacity'),
    ];

    try {
      // Add Drives folder - using TS4500 specific class
      menuItems.push(
        new MenuFolder(
          'Drives',
          `${this.hwType}/logical-library-drives?ids=${this.itemId}${tapeGroupQuery(this.group_id)}`,
          this.hwType,
          'drive',
          this.itemId,
          Ibmts4500LogicallibrarydrivesFolder
        )
      );

      // Add FC Ports folder - using TS4500 specific class
      menuItems.push(
        new MenuFolder(
          'FC Ports',
          `${this.hwType}/logical-library-fcports?ids=${this.itemId}${tapeGroupQuery(this.group_id)}`,
          this.hwType,
          'fcport',
          this.itemId,
          Ibmts4500LogicallibraryfcportsFolder
        )
      );

      // Add SAS Ports folder - using TS4500 specific class
      menuItems.push(
        new MenuFolder(
          'SAS Ports',
          `${this.hwType}/logical-library-sasports?ids=${this.itemId}${tapeGroupQuery(this.group_id)}`,
          this.hwType,
          'sasport',
          this.itemId,
          Ibmts4500LogicallibrarysasportsFolder
        )
      );

      // Add Data Cartridges folder - using TS4500 specific class
      menuItems.push(
        new MenuFolder(
          'Data Cartridges',
          `${this.hwType}/logical-library-cartridges?ids=${this.itemId}${tapeGroupQuery(this.group_id)}`,
          this.hwType,
          'cartridge_data',
          this.itemId,
          Ibmts4500LogicallibrarycartridgesFolder
        )
      );

    } catch (error) {
      // console.error(`[Ibmts4500LogicallibraryFolder.getChildren] Error loading logical library ${this.itemId} structure:`, error);
    }

    this.children = menuItems;
    return menuItems;
  }
}

export class Ibmts4500LogicallibraryfcportsFolder extends TapeLibrarySubsystemFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      new MenuLink('Configuration', `${this.hwType}/fcports-configuration?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'configuration'),
    ];

    this.children = menuItems;
    return menuItems;
  }
}

export class Ibmts4500LogicallibrarysasportsFolder extends TapeLibrarySubsystemFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      new MenuLink('Configuration', `${this.hwType}/sasports-configuration?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'configuration'),
    ];

    this.children = menuItems;
    return menuItems;
  }
}

export class Ibmts4500LogicallibrarycartridgesFolder extends TapeLibraryCartridgesFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id, true);
  }
}

// ============================================================================
// DRIVE FOLDERS & CLASSES
// ============================================================================

export class Ibmts4500DrivesFolder extends TapeLibraryDrivesFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  protected createDriveItemsFolder(): typeof TapeLibraryDriveItemsFolder {
    return Ibmts4500DriveItemsFolder;
  }
}

export class Ibmts4500DriveItemsFolder extends TapeLibraryDriveItemsFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

export class Ibmts4500LogicallibrarydrivesFolder extends TapeLibraryDrivesFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  protected createDriveItemsFolder(): typeof TapeLibraryDriveItemsFolder {
    return Ibmts4500DrivesitemsFolder;
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      // Drives level pages - aggregate data for all drives in this logical library
      new MenuLink('Configuration', `${this.hwType}/drives-configuration?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'configuration'),
      new MenuLink('Utilization', `${this.hwType}/drives-utilization?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'utilization'),
      new MenuLink('Totals', `${this.hwType}/drives-totals?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'totals'),
      //new MenuLink('Health Status', `${this.hwType}/drives-health-status?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'healthstatus'),
    ];

    try {
      // Use factory method to get the correct folder class
      const DriveItemsFolderClass = this.createDriveItemsFolder();

      // Add Items folder for individual drives
      menuItems.push(
        new MenuFolder(
          'Items',
          `${this.hwType}/drives-items?ids=${this.itemId}${tapeGroupQuery(this.group_id)}`,
          this.hwType,
          'drive',
          this.itemId,
          DriveItemsFolderClass
        )
      );

    } catch (error) {
      // console.error(`[Ibmts4500LogicallibrarydrivesFolder.getChildren] Error loading drives for logical library ${this.itemId}:`, error);
    }

    this.children = menuItems;
    return menuItems;
  }
}

export class Ibmts4500DrivesitemsFolder extends TapeLibraryDriveItemsFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

// ============================================================================
// SYSTEM FOLDERS (CARTRIDGES, EVENTS, ACCESSORS)
// ============================================================================

export class Ibmts4500RoboticaccessorsFolder extends TapeLibraryRoboticAccessorsFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

export class Ibmts4500CartridgesFolder extends TapeLibraryCartridgesFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id, false);
  }
}

export class Ibmts4500CleaningcartridgesFolder extends TapeLibraryCleaningCartridgesFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

export class Ibmts4500DiagnosticcartridgesFolder extends TapeLibraryDiagnosticCartridgesFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

export class Ibmts4500UnassignedcartridgesFolder extends TapeLibraryUnassignedDataCartridgesFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

export class Ibmts4500EventsFolder extends TapeLibraryEventsFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

// ============================================================================
// SPECIAL PAGE CLASSES
// ============================================================================

// export class Ibmts4500RoboticaccessorshealthstatusPage extends TapeLibraryHealthStatusPage {
//   hwType: string;
//   protected repository: TapeLibraryRepository;

//   async getContent(): Promise<Tab<Box>[]> {
//     const baseTabs = await super.getContent();

//     // Modify the first tab to include TS4500 specific information
//     if (baseTabs.length > 0) {
//       const mainTab = baseTabs[0];

//       // Update tab title to include TS4500 branding
//       if (mainTab.title) {
//         mainTab.title = mainTab.title.replace('Health Status', 'IBM TS4500 Robotic Accessors Health Status');
//       }

//       // Add TS4500 specific health information box
//       const ts4500SpecificBox = new Table();

//       ts4500SpecificBox.addHeader({ value: 'Cartridge Access', property: 'cartridgeAccess', trim: false })
//         .addHeader({ value: 'Drive Access', property: 'driveAccess', trim: false })
//         .addHeader({ value: 'State', property: 'state', trim: false })
//         .addHeader({ value: 'Severity', property: 'severity', trim: false })
//         .addHeader({ value: 'Description', property: 'description', trim: false })
//         .addHeader({ value: 'Requires Attention', property: 'requiresAttention', trim: false });
//       ts4500SpecificBox.addRow([
//         { order: 0, value: 'Cartridge Access' },
//         { order: 1, value: 'Drive Access' },
//         { order: 2, value: 'State' },
//         { order: 3, value: 'Severity' },
//         { order: 4, value: 'Description' },
//         { order: 5, value: 'Requires Attention' }
//       ]);

//       // Add the TS4500 specific box to the tab content
//       if (mainTab.content) {
//         mainTab.content.push(ts4500SpecificBox.generateBox());
//       } else {
//         mainTab.content = [ts4500SpecificBox.generateBox()];
//       }
//     }

//     return baseTabs;
//   }
// }

export class Ibmts4500AllcartridgesconfigurationPage extends Ibmts4500CartridgesConfigurationPage {
  constructor(itemId: string, request: Request, parentId?: string) {
    const isLogicalLibraryFilter = request?.query?.use_logical_library === 'true' || false;
    super(itemId, request, parentId, isLogicalLibraryFilter);
  }
}

// export class Ibmts4500AssigneddatacartridgesconfigurationPage extends TapeLibraryAssignedDataCartridgesPage {
//   hwType: string;

//   constructor(itemId: string, request: Request, group_id?: string) {
//     super(itemId, request, group_id);
//     this.hwType = HwTypeKey.IBMTS4500;
//   }

//   async getPageTitle(): Promise<string> {
//     return `IBM TS4500 Assigned Data Cartridges Configuration`;
//   }

//   async getContent(): Promise<Tab<Box>[]> {
//     const baseTabs = await super.getContent();

//     // Enhance tab titles with TS4500 branding
//     baseTabs.forEach(tab => {
//       if (tab.title === 'Overview') {
//         tab.title = 'IBM TS4500 Assigned Cartridges Overview';
//       } else if (tab.title === 'Configuration Details') {
//         tab.title = 'TS4500 Assigned Cartridges Configuration';
//       } else if (tab.title === 'Logical Library Analysis') {
//         tab.title = 'TS4500 Logical Library Analysis';
//       }
//     });

//     return baseTabs;
//   }
// }

// ============================================================================
// PAGE EXPORTS - Device Pages
// ============================================================================
export const Ibmts4500DevicecapacityPage = _Ibmts4500DevicecapacityPage;
export const Ibmts4500DevicetotalsPage = _Ibmts4500DevicetotalsPage;
export const Ibmts4500DeviceconfigurationPage = _Ibmts4500DeviceconfigurationPage;
export const Ibmts4500DeviceoverviewPage = _Ibmts4500DeviceoverviewPage;
export const Ibmts4500DevicehealthstatusPage = _Ibmts4500DevicehealthstatusPage;
export const Ibmts4500DevicetopologyPage = _Ibmts4500DevicetopologyPage;

// ============================================================================
// PAGE EXPORTS - Logical Libraries Pages
// ============================================================================
export const Ibmts4500LogicallibrariescapacityPage = _Ibmts4500LogicallibrariescapacityPage;
export const Ibmts4500LogicallibrariesconfigurationPage = _Ibmts4500LogicallibrariesconfigurationPage;
export const Ibmts4500LogicallibrariesoverviewPage = _Ibmts4500LogicallibrariesoverviewPage;

// ============================================================================
// PAGE EXPORTS - Logical Library Pages
// ============================================================================
export const Ibmts4500LogicallibrarycapacityPage = _Ibmts4500LogicallibrarycapacityPage;
export const Ibmts4500LogicallibraryconfigurationPage = _Ibmts4500LogicallibraryconfigurationPage;
export const Ibmts4500LogicallibraryoverviewPage = _Ibmts4500LogicallibraryoverviewPage;

// ============================================================================
// PAGE EXPORTS - Drive Pages
// ============================================================================
export const Ibmts4500DrivesutilizationPage = _Ibmts4500DrivesutilizationPage;
export const Ibmts4500DrivesconfigurationPage = _Ibmts4500DrivesconfigurationPage;
export const Ibmts4500DrivestotalsPage = _Ibmts4500DrivestotalsPage;
export const Ibmts4500DrivePage = _Ibmts4500DrivePage;

// ============================================================================
// PAGE EXPORTS - Port Pages
// ============================================================================
export const Ibmts4500FcportsconfigurationPage = _Ibmts4500FcportsconfigurationPage;
export const Ibmts4500SasportsconfigurationPage = _Ibmts4500SasportsconfigurationPage;

// ============================================================================
// PAGE EXPORTS - Frame Pages
// ============================================================================
export const Ibmts4500FramesconfigurationPage = _Ibmts4500FramesconfigurationPage;
export const Ibmts4500FrameconfigurationPage = _Ibmts4500FrameconfigurationPage;
export const Ibmts4500FrameslotsconfigurationPage = _Ibmts4500FrameSlotsConfigurationPage;
export const Ibmts4500FrameiostationsconfigurationPage = _Ibmts4500FrameIOStationsConfigurationPage;
export const Ibmts4500FramepowersuppliesconfigurationPage = _Ibmts4500FramePowerSuppliesConfigurationPage;
export const Ibmts4500FrameethernetportsconfigurationPage = _Ibmts4500FrameEthernetPortsConfigurationPage;

// ============================================================================
// PAGE EXPORTS - System Pages
// ============================================================================
export const Ibmts4500EventsallPage = _Ibmts4500EventsallPage;
export const Ibmts4500HealthstatusPage = _Ibmts4500HealthstatusPage;

// ============================================================================
// PAGE EXPORTS - HwType Pages
// ============================================================================
export const Ibmts4500TopologyPage = _Ibmts4500TopologyPage;
export const Ibmts4500RoboticaccessorsconfigurationPage = _Ibmts4500RoboticaccessorsconfigurationPage;