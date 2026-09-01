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
import { AbstractTapeLibraryFolder, TapeLibraryRepository } from './tapelibrary';

// ============================================================================
// IMPORTS - TapeLibrary Folders
// ============================================================================
import { TapeLibraryLogicalLibrariesFolder, TapeLibraryDrivesFolder, TapeLibraryDriveItemsFolder } from './tapelibrary/folders/library/logical/TapeLibraryLogicalLibrariesFolder';
import { TapeLibraryDataCartridgesFolder } from './tapelibrary/folders/cartridges/TapeLibraryDataCartridgesFolder';
import { TapeLibraryRoboticAccessorsFolder } from './tapelibrary/folders/robotics/TapeLibraryRoboticAccessorsFolder';
import { TapeLibraryCleaningCartridgesFolder } from './tapelibrary/folders/cartridges/TapeLibraryCleaningCartridgesFolder';
import { TapeLibraryUnassignedDataCartridgesFolder } from './tapelibrary/folders/cartridges/TapeLibraryUnassignedDataCartridgesFolder';

import { TapeLibrarySlotsFolder } from './tapelibrary/folders/slots/TapeLibrarySlotsFolder';
import { TapeLibraryLogicalLibrarySlotsFolder } from './tapelibrary/folders/slots/TapeLibraryLogicalLibrarySlotsFolder';

// ============================================================================
// IMPORTS - Quantum Scalar Specific Pages
// ============================================================================
// Device Pages
import { QuantumScalarDevicecapacityPage as _QuantumScalarDevicecapacityPage } from './quantumscalar/pages/device/QuantumScalarDevicecapacityPage';
import { QuantumScalarDeviceconfigurationPage as _QuantumScalarDeviceconfigurationPage } from './quantumscalar/pages/device/QuantumScalarDeviceconfigurationPage';
import { QuantumScalarDevicehealthstatusPage as _QuantumScalarDevicehealthstatusPage } from './quantumscalar/pages/device/QuantumScalarDevicehealthstatusPage';
import { QuantumScalarDeviceoverviewPage as _QuantumScalarDeviceoverviewPage } from './quantumscalar/pages/device/QuantumScalarDeviceoverviewPage';
import { QuantumScalarDeviceTopologyPage as _QuantumScalarDeviceTopologyPage } from './quantumscalar/pages/device/QuantumScalarDeviceTopologyPage';
import { QuantumScalarDevicetotalsPage as _QuantumScalarDevicetotalsPage } from './quantumscalar/pages/device/QuantumScalarDevicetotalsPage';

// HwType Pages
import { QuantumscalarTopologyPage as _QuantumscalarTopologyPage } from './quantumscalar/pages/hwtype/QuantumscalarTopologyPage';

// Logical Library Pages
import { QuantumScalarLogicallibraryconfigurationPage as _QuantumScalarLogicallibraryconfigurationPage } from './quantumscalar/pages/logicallibrary/QuantumScalarLogicallibraryconfigurationPage';
import { QuantumScalarLogicallibrarycapacityPage as _QuantumScalarLogicallibrarycapacityPage } from './quantumscalar/pages/logicallibrary/QuantumScalarLogicallibrarycapacityPage';
import { QuantumScalarLogicallibrariescapacityPage as _QuantumScalarLogicallibrariescapacityPage } from './quantumscalar/pages/logicallibraries/QuantumScalarLogicallibrariescapacityPage';
import { QuantumScalarLogicallibrariesconfigurationPage as _QuantumScalarLogicallibrariesconfigurationPage } from './quantumscalar/pages/logicallibraries/QuantumScalarLogicallibrariesconfigurationPage';

// Drive Pages
import { QuantumScalarDrivesconfigurationPage as _QuantumScalarDrivesconfigurationPage } from './quantumscalar/pages/drives/QuantumScalarDrivesconfigurationPage';
import { QuantumScalarDrivesutilizationPage as _QuantumScalarDrivesutilizationPage } from './quantumscalar/pages/drives/QuantumScalarDrivesutilizationPage';
import { QuantumScalarDrivePage as _QuantumScalarDrivePage } from './quantumscalar/pages/drives/QuantumScalarDrivePage';
import { QuantumScalarDrivestotalsPage as _QuantumScalarDrivestotalsPage } from './quantumscalar/pages/drives/QuantumScalarDrivestotalsPage';

// Slots Pages
import { QuantumScalarSlotsConfigurationPage as _QuantumScalarSlotsConfigurationPage } from './quantumscalar/pages/slots/QuantumScalarSlotsConfigurationPage';
import { QuantumScalarLogicallibraryslotsPage as _QuantumScalarLogicallibraryslotsPage } from './quantumscalar/pages/slots/QuantumScalarLogicallibraryslotsPage';

// Cartridge Pages - Legacy imports removed, using unified page

// System Pages
import { QuantumScalarEventsallPage as _QuantumScalarEventsallPage } from './quantumscalar/pages/events/QuantumScalarEventsallPage';
import { QuantumScalarRoboticaccessorsconfigurationPage as _QuantumScalarRoboticaccessorsconfigurationPage } from './quantumscalar/pages/accessors/QuantumScalarRoboticaccessorsconfigurationPage';
import { QuantumScalarHealthstatusPage as _QuantumScalarHealthstatusPage } from './quantumscalar/pages/health/QuantumScalarHealthstatusPage';

// Structure Pages
import { QuantumScalarPhysicallibraryConfigurationPage as _QuantumScalarPhysicallibraryConfigurationPage } from './quantumscalar/pages/physicallibrary/QuantumScalarPhysicallibraryConfigurationPage';

import { QuantumScalarCartridgesconfigurationPage as _QuantumScalarCartridgesconfigurationPage } from './quantumscalar/pages/cartridges/QuantumScalarCartridgesconfigurationPage';

// Component Configuration Pages
import { QuantumScalarBladesconfigurationPage as _QuantumScalarBladesconfigurationPage } from './quantumscalar/pages/blades/QuantumScalarBladesconfigurationPage';
import { QuantumScalarMagazinesconfigurationPage as _QuantumScalarMagazinesconfigurationPage } from './quantumscalar/pages/magazines/QuantumScalarMagazinesconfigurationPage';
import { QuantumScalarRobotsconfigurationPage as _QuantumScalarRobotsconfigurationPage } from './quantumscalar/pages/robots/QuantumScalarRobotsconfigurationPage';

// Partition Pages
import { QuantumScalarPartitionsconfigurationPage as _QuantumScalarPartitionsconfigurationPage } from './quantumscalar/pages/partitions/QuantumScalarPartitionsconfigurationPage';
import { QuantumScalarPartitionUtilizationPage as _QuantumScalarPartitionUtilizationPage } from './quantumscalar/pages/partitions/QuantumScalarPartitionUtilizationPage';

// Port Pages
import { QuantumScalarPortsconfigurationPage as _QuantumScalarPortsconfigurationPage } from './quantumscalar/pages/ports/QuantumScalarPortsconfigurationPage';

// IE Station Pages
import { QuantumScalarIEStationsconfigurationPage as _QuantumScalarIEStationsconfigurationPage } from './quantumscalar/pages/iestations/QuantumScalarIEStationsconfigurationPage';

// Tower Pages
import { QuantumScalarTowersconfigurationPage as _QuantumScalarTowersconfigurationPage } from './quantumscalar/pages/towers/QuantumScalarTowersconfigurationPage';

// Segments and Elements Pages
import { QuantumScalarLogicallibrarySegmentsconfigurationPage as _QuantumScalarLogicallibrarySegmentsconfigurationPage } from './quantumscalar/pages/segments/QuantumScalarSegmentsconfigurationPage';
import { QuantumScalarLogicallibraryElementsconfigurationPage as _QuantumScalarLogicallibraryElementsconfigurationPage } from './quantumscalar/pages/elements/QuantumScalarElementsconfigurationPage';

// Data Loader - Legacy removed, using specific data loaders

// ============================================================================
// ROOT FOLDER CLASSES
// ============================================================================

export class QuantumscalarRootFolder extends TapeLibraryRootFolder {
  constructor(hwType?: string, subsystem?: string, itemId?: string, request?: any) {
    super(HwTypeKey.QUANTUMSCALAR, subsystem, itemId, request);
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}

export class QuantumscalarLibraryFolder extends AbstractTapeLibraryFolder {
  public hwType: string;
  protected repository: TapeLibraryRepository;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.hwType = HwTypeKey.QUANTUMSCALAR;
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  /**
   * Override getCommonDeviceMenuItems to use correct hwType
   */
  protected getCommonDeviceMenuItems(): MenuItem[] {
    return [
      new MenuLink('Summary', `${this.hwType}/device-overview?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'overview', this.itemId),
      new MenuLink('Configuration', `${this.hwType}/device-configuration?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'configuration', this.itemId),
      new MenuLink('Health Status', `${this.hwType}/device-health-status?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'healthstatus', this.itemId),
      new MenuLink('Capacity', `${this.hwType}/device-capacity?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'capacity', this.itemId),
      new MenuLink('Totals', `${this.hwType}/device-totals?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'totals', this.itemId),
      new MenuLink('Topology', `${this.hwType}/device-topology?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'topology', this.itemId),
    ];
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = this.getCommonDeviceMenuItems();

    try {
      // Add Physical Library folder
      // console.log(`[QuantumscalarLibraryFolder.getChildren] Adding Physical Library folder`);

      // NOTE: Move to library assigned by owner in partition

      // menuItems.push(
      //   this.createMenuFolder(
      //     'Segments',
      //     'segments',
      //     'segment',
      //     this.itemId,
      //     QuantumscalarSegmentsFolder
      //   )
      // );

      // menuItems.push(
      //   this.createMenuFolder(
      //     'Elements',
      //     'elements',
      //     'element',
      //     this.itemId,
      //     QuantumscalarElementsFolder
      //   )
      // );

      // menuItems.push(
      //   this.createMenuFolder(
      //     'Physical Library',
      //     'physical-library',
      //     'physicallibrary',
      //     this.itemId,
      //     QuantumscalarPhysicallibraryFolder
      //   )
      // );

      // Add Logical Libraries folder
      // console.log(`[QuantumscalarLibraryFolder.getChildren] Adding Logical Libraries folder`);
      menuItems.push(
        this.createMenuFolder(
          'Logical Libraries',
          'library-logical-libraries',
          'logicallibrary',
          this.itemId,
          QuantumscalarLibrarylogicallibrariesFolder
        )
      );

      // Add Drives folder
      // console.log(`[QuantumscalarLibraryFolder.getChildren] Adding Drives folder`);
      // menuItems.push(
      //   this.createMenuFolder(
      //     'Drives',
      //     'drives',
      //     'drive',
      //     this.itemId,
      //     QuantumscalarDrivesFolder
      //   )
      // );

      // Add I/O Blades folder
      // console.log(`[QuantumscalarLibraryFolder.getChildren] Adding I/O Blades folder`);
      menuItems.push(
        this.createMenuFolder(
          'I/O Blades',
          'io-blades',
          'ioblade',
          this.itemId,
          QuantumscalarIobladesFolder
        )
      );

      // Add Magazines folder
      // console.log(`[QuantumscalarLibraryFolder.getChildren] Adding Magazines folder`);
      menuItems.push(
        this.createMenuFolder(
          'Magazines',
          'magazines',
          'magazine',
          this.itemId,
          QuantumscalarMagazinesFolder
        )
      );

      // Add Robots folder
      // console.log(`[QuantumscalarLibraryFolder.getChildren] Adding Robots folder`);
      menuItems.push(
        this.createMenuFolder(
          'Robots',
          'robots',
          'robot',
          this.itemId,
          QuantumscalarRobotsFolder
        )
      );

      // Add Ports folder
      // console.log(`[QuantumscalarLibraryFolder.getChildren] Adding Ports folder`);
      menuItems.push(
        this.createMenuFolder(
          'Ports',
          'ports',
          'port',
          this.itemId,
          QuantumscalarPortsFolder
        )
      );

      // Add IE Stations folder
      // console.log(`[QuantumscalarLibraryFolder.getChildren] Adding IE Stations folder`);
      menuItems.push(
        this.createMenuFolder(
          'IE Stations',
          'ie-stations',
          'iestation',
          this.itemId,
          QuantumscalarIestationsFolder
        )
      );

      // Add Towers folder (i6000 only)
      // console.log(`[QuantumscalarLibraryFolder.getChildren] Adding Towers folder`);
      menuItems.push(
        this.createMenuFolder(
          'Towers',
          'towers',
          'tower',
          this.itemId,
          QuantumscalarTowersFolder
        )
      );

      // Add Cartridges folder
      // console.log(`[QuantumscalarLibraryFolder.getChildren] Adding Cartridges folder`);
      menuItems.push(
        this.createMenuFolder(
          'Cartridges',
          'cartridges',
          'cartridge',
          this.itemId,
          QuantumscalarCartridgesFolder
        )
      );

      // // Add Events & RAS folder
      // // console.log(`[QuantumscalarLibraryFolder.getChildren] Adding Events & RAS folder`);
      // menuItems.push(
      //   this.createMenuFolder(
      //     'Events & RAS',
      //     'events-ras',
      //     'events',
      //     this.itemId,
      //     QuantumscalarEventsrasFolder
      //   )
      // );

      // console.log(`[QuantumscalarLibraryFolder.getChildren] Final menu items count: ${menuItems.length}`);
    } catch (error) {
      // console.error(`[QuantumscalarLibraryFolder.getChildren] Error occurred:`, error);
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


export class QuantumscalarLibrarylogicallibrariesFolder extends TapeLibraryLogicalLibrariesFolder {

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  protected createLogicalLibraryFolder(): any {
    return QuantumscalarLogicallibraryFolder;
  }
}

export class QuantumscalarLogicallibraryFolder extends AbstractTapeLibraryFolder {
  public hwType: string = HwTypeKey.QUANTUMSCALAR;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId);
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      this.createMenuLink('Configuration', 'logical-library-configuration', 'configuration'),
      this.createMenuLink('Capacity', 'logical-library-capacity', 'capacity'),
    ];

    try {
      // Add Drives folder for this logical library
      menuItems.push(
        this.createMenuFolder(
          'Drives',
          'logical-library-drives',
          'drive',
          this.itemId,
          QuantumscalarLogicallibrarydrivesFolder
        )
      );

      // Add Segments folder for this logical library
      menuItems.push(
        this.createMenuFolder(
          'Segments',
          'logical-library-segments',
          'segment',
          this.itemId,
          QuantumscalarLogicallibrarysegmentsFolder
        )
      );

      // Add Elements folder for this logical library
      menuItems.push(
        this.createMenuFolder(
          'Elements',
          'logical-library-elements',
          'element',
          this.itemId,
          QuantumscalarLogicallibraryelementsFolder
        )
      );
    } catch (error) {
      // console.error('[QuantumscalarLogicallibraryFolder] Error adding folders:', error);
    }

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}

export class QuantumscalarLogicallibrarydrivesFolder extends TapeLibraryDrivesFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  protected createDriveItemsFolder(): typeof TapeLibraryDriveItemsFolder {
    return QuantumscalarDrivesitemsFolder;
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      // Drives level pages - aggregate data for all drives in this logical library
      new MenuLink('Configuration', `${this.hwType}/drives-configuration?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'configuration'),
      new MenuLink('Utilization', `${this.hwType}/drives-utilization?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'utilization'),
      new MenuLink('Totals', `${this.hwType}/drives-totals?item_id=${this.itemId}${tapeGroupQuery(this.group_id)}`, 'totals'),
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
      // console.error('[QuantumscalarLogicallibrarydrivesFolder] Error loading drives for logical library:', error);
    }

    this.children = menuItems;
    return menuItems;
  }
}

export class QuantumscalarLogicallibrarycartridgesFolder extends TapeLibraryDataCartridgesFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

export class QuantumscalarLogicallibrarycartridgescleaningFolder extends TapeLibraryCleaningCartridgesFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

export class QuantumscalarLogicallibrarycartridgesunassignedFolder extends TapeLibraryUnassignedDataCartridgesFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

export class QuantumscalarLogicallibraryslotsFolder extends TapeLibraryLogicalLibrarySlotsFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

// ============================================================================
// DRIVE FOLDERS & CLASSES
// ============================================================================

export class QuantumscalarDrivesFolder extends AbstractTapeLibraryFolder {
  public hwType: string = HwTypeKey.QUANTUMSCALAR;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId);
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      // Drives level pages - aggregate data for all drives
      this.createMenuLink('Configuration', 'drives-configuration', 'configuration'),
      this.createMenuLink('Utilization', 'drives-utilization', 'utilization'),
      this.createMenuLink('Totals', 'drives-totals', 'totals'),
    ];

    try {
      // Add Items folder for individual drives
      menuItems.push(
        this.createMenuFolder(
          'Items',
          'drives-items',
          'drive',
          this.itemId,
          QuantumscalarDrivesitemsFolder
        )
      );
    } catch (error) {
      // console.error('[QuantumscalarDrivesFolder] Error loading drives folder structure:', error);
    }

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}

export class QuantumscalarDrivesitemsFolder extends TapeLibraryDriveItemsFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

// ============================================================================
// STRUCTURE FOLDERS - Physical Library, I/O Blades, Magazines, Robots
// ============================================================================

export class QuantumscalarSegmentsFolder extends AbstractTapeLibraryFolder {
  public hwType: string = HwTypeKey.QUANTUMSCALAR;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      this.createMenuLink('Configuration', 'segments-configuration', 'configuration'),
    ];

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}

export class QuantumscalarElementsFolder extends AbstractTapeLibraryFolder {
  public hwType: string = HwTypeKey.QUANTUMSCALAR;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      this.createMenuLink('Configuration', 'elements-configuration', 'configuration'),
    ];

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}

export class QuantumscalarIobladesFolder extends AbstractTapeLibraryFolder {
  public hwType: string = HwTypeKey.QUANTUMSCALAR;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      this.createMenuLink('Configuration', 'ioblades-configuration', 'configuration'),
    ];

    // try {
    //   // Load IO blades from repository and create dynamic menu items
    //   const ioBlades = await this.repository.findBySubsystem('ioblade', this.itemId, this.hwType);

    //   ioBlades.forEach(blade => {
    //     const bladeLabel = blade.label || `Blade ${blade.item_id}`;
    //     menuItems.push(
    //       this.createMenuFolder(
    //         bladeLabel,
    //         `ioblade-${blade.item_id}`,
    //         'ioblade',
    //         blade.item_id,
    //         QuantumscalarIobladeFolder
    //       )
    //     );
    //   });
    // } catch (error) {
    //   // console.error('[QuantumscalarIobladesFolder] Error loading IO blades:', error);
    // }

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}
/**
 * @deprecated
 */
export class QuantumscalarIobladeFolder extends AbstractTapeLibraryFolder {
  public hwType: string = HwTypeKey.QUANTUMSCALAR;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      this.createMenuLink('Configuration', 'ioblade-configuration', 'configuration'),
    ];

    // // Determine blade type and add appropriate menu items
    // try {
    //   const bladeInfo = await this.repository.getItemInfo(this.itemId);
    //   if (bladeInfo?.label?.includes('FC')) {
    //     menuItems.push(
    //       this.createMenuLink('Ports', 'ioblade-ports', 'ports'),
    //       this.createMenuLink('Zoning', 'ioblade-zoning', 'zoning'),
    //       this.createMenuLink('Health Status', 'ioblade-health-status', 'healthstatus')
    //     );
    //   } else if (bladeInfo?.label?.includes('ETH')) {
    //     menuItems.push(
    //       this.createMenuLink('Power Control', 'ioblade-power-control', 'powercontrol')
    //     );
    //   }
    // } catch (error) {
    //   // console.error('[QuantumscalarIobladeFolder] Error determining blade type:', error);
    // }

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}

export class QuantumscalarMagazinesFolder extends AbstractTapeLibraryFolder {
  public hwType: string = HwTypeKey.QUANTUMSCALAR;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      this.createMenuLink('Configuration', 'magazines-configuration', 'configuration'),
    ];

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}

export class QuantumscalarRobotsFolder extends AbstractTapeLibraryFolder {
  public hwType: string = HwTypeKey.QUANTUMSCALAR;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      this.createMenuLink('Configuration', 'robots-configuration', 'configuration')
    ];

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}

export class QuantumscalarPortsFolder extends AbstractTapeLibraryFolder {
  public hwType: string = HwTypeKey.QUANTUMSCALAR;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      this.createMenuLink('Configuration', 'ports-configuration', 'configuration'),
    ];

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}

export class QuantumscalarIestationsFolder extends AbstractTapeLibraryFolder {
  public hwType: string = HwTypeKey.QUANTUMSCALAR;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      this.createMenuLink('Configuration', 'iestations-configuration', 'configuration'),
    ];

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}

export class QuantumscalarTowersFolder extends AbstractTapeLibraryFolder {
  public hwType: string = HwTypeKey.QUANTUMSCALAR;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      this.createMenuLink('Configuration', 'towers-configuration', 'configuration'),
    ];

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}

export class QuantumscalarCartridgesFolder extends AbstractTapeLibraryFolder {
  public hwType: string = HwTypeKey.QUANTUMSCALAR;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      this.createMenuLink('Configuration', 'cartridges-configuration', 'cartridge'),
    ];

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}

// ============================================================================
// SYSTEM FOLDERS (CARTRIDGES, EVENTS, ACCESSORS, SLOTS) - LEGACY SUPPORT
// ============================================================================

export class QuantumscalarRoboticaccessorsFolder extends TapeLibraryRoboticAccessorsFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

export class QuantumscalarSlotsFolder extends TapeLibrarySlotsFolder {
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

// ============================================================================
// LOGICAL LIBRARY SEGMENTS AND ELEMENTS FOLDERS
// ============================================================================

export class QuantumscalarLogicallibrarysegmentsFolder extends AbstractTapeLibraryFolder {
  public hwType: string = HwTypeKey.QUANTUMSCALAR;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId);
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      this.createMenuLink('Configuration', 'logical-library-segments-configuration', 'configuration'),
    ];

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}

export class QuantumscalarLogicallibraryelementsFolder extends AbstractTapeLibraryFolder {
  public hwType: string = HwTypeKey.QUANTUMSCALAR;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId);
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      this.createMenuLink('Configuration', 'logical-library-elements-configuration', 'configuration'),
    ];

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}

// ============================================================================
// PAGE EXPORTS - Device Pages
// ============================================================================
export const QuantumscalarDevicecapacityPage = _QuantumScalarDevicecapacityPage;
export const QuantumscalarDeviceconfigurationPage = _QuantumScalarDeviceconfigurationPage;
export const QuantumscalarDevicehealthstatusPage = _QuantumScalarDevicehealthstatusPage;
export const QuantumscalarDeviceoverviewPage = _QuantumScalarDeviceoverviewPage;
export const QuantumscalarDevicetopologyPage = _QuantumScalarDeviceTopologyPage;
export const QuantumscalarDevicetotalsPage = _QuantumScalarDevicetotalsPage;

// ============================================================================
// PAGE EXPORTS - Logical Library Pages
// ============================================================================
export const QuantumscalarLogicallibraryconfigurationPage = _QuantumScalarLogicallibraryconfigurationPage;
export const QuantumscalarLogicallibrarycapacityPage = _QuantumScalarLogicallibrarycapacityPage;
export const QuantumscalarLogicallibrariescapacityPage = _QuantumScalarLogicallibrariescapacityPage;
export const QuantumscalarLogicallibrariesconfigurationPage = _QuantumScalarLogicallibrariesconfigurationPage;

// ============================================================================
// PAGE EXPORTS - Drive Pages
// ============================================================================
export const QuantumscalarDrivesconfigurationPage = _QuantumScalarDrivesconfigurationPage;
export const QuantumscalarDrivestotalsPage = _QuantumScalarDrivestotalsPage;
export const QuantumscalarDrivesutilizationPage = _QuantumScalarDrivesutilizationPage;
export const QuantumscalarDrivePage = _QuantumScalarDrivePage;

// ============================================================================
// PAGE EXPORTS - Slots Pages
// ============================================================================
export const QuantumscalarSlotsconfigurationPage = _QuantumScalarSlotsConfigurationPage;
export const QuantumscalarLogicallibraryslotsPage = _QuantumScalarLogicallibraryslotsPage;

// ============================================================================
// PAGE EXPORTS - Cartridge Pages (Legacy exports removed - using unified page)
// ============================================================================

// ============================================================================
// PAGE EXPORTS - System Pages
// ============================================================================
export const QuantumscalarEventsallPage = _QuantumScalarEventsallPage;
export const QuantumscalarRoboticaccessorsconfigurationPage = _QuantumScalarRoboticaccessorsconfigurationPage;
export const QuantumscalarHealthstatusPage = _QuantumScalarHealthstatusPage;

// ============================================================================
// PAGE EXPORTS - HwType Pages
// ============================================================================
export const QuantumscalarTopologyPage = _QuantumscalarTopologyPage;

// ============================================================================
// PAGE EXPORTS - Logical Library Pages - Drives
// ============================================================================
export const QuantumscalarPhysicallibraryconfigurationPage = _QuantumScalarPhysicallibraryConfigurationPage;

export const QuantumscalarCartridgesconfigurationPage = _QuantumScalarCartridgesconfigurationPage;

// ============================================================================
// COMPONENT CONFIGURATION PAGES EXPORTS
// ============================================================================
export const QuantumscalarIobladesconfigurationPage = _QuantumScalarBladesconfigurationPage;
export const QuantumscalarMagazinesconfigurationPage = _QuantumScalarMagazinesconfigurationPage;
export const QuantumscalarRobotsconfigurationPage = _QuantumScalarRobotsconfigurationPage;

// ============================================================================
// PARTITION PAGES EXPORTS
// ============================================================================
export const QuantumscalarPartitionsconfigurationPage = _QuantumScalarPartitionsconfigurationPage;
export const QuantumscalarPartitionutilizationPage = _QuantumScalarPartitionUtilizationPage;

// ============================================================================
// PORT PAGES EXPORTS
// ============================================================================
export const QuantumscalarPortsconfigurationPage = _QuantumScalarPortsconfigurationPage;

// ============================================================================
// IE STATION PAGES EXPORTS
// ============================================================================
export const QuantumscalarIestationsconfigurationPage = _QuantumScalarIEStationsconfigurationPage;

// ============================================================================
// TOWER PAGES EXPORTS
// ============================================================================
export const QuantumscalarTowersconfigurationPage = _QuantumScalarTowersconfigurationPage;

// ============================================================================
// SEGMENTS AND ELEMENTS PAGES EXPORTS
// ============================================================================
export const QuantumscalarLogicallibrarysegmentsconfigurationPage = _QuantumScalarLogicallibrarySegmentsconfigurationPage;
export const QuantumscalarLogicallibraryelementsconfigurationPage = _QuantumScalarLogicallibraryElementsconfigurationPage;

