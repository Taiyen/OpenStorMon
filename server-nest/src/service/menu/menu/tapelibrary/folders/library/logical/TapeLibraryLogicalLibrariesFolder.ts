import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MenuFolder, MenuLink, MenuItem } from "@xormon/common/menuResponse.dto";
import { TapeLibrarySubsystemFolder } from '../../../base/TapeLibrarySubsystemFolder';
import { TapeLibraryRepository } from '../../../repositories/TapeLibraryRepository';
import { TapeLibraryDataCartridgesFolder } from '../../cartridges/TapeLibraryDataCartridgesFolder';
import { TapeLibraryCleaningCartridgesFolder } from '../../cartridges/TapeLibraryCleaningCartridgesFolder';
import { TapeLibraryLogicalLibrarySlotsFolder } from '../../slots/TapeLibraryLogicalLibrarySlotsFolder';
import { Request } from 'express';

export abstract class TapeLibraryLogicalLibrariesFolder extends TapeLibrarySubsystemFolder {
  protected repository: TapeLibraryRepository;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.repository = new TapeLibraryRepository();
    this.subsystem = 'logicallibrary';
  }

  protected abstract createLogicalLibraryFolder(): typeof TapeLibraryLogicalLibraryFolder;

  async getChildren(): Promise<MenuItem[]> {
    const gq = this.groupQuery();
    const menuItems: MenuItem[] = [
      new MenuLink('Configuration', `${this.hwType}/logical-libraries-configuration?item_id=${this.itemId}${gq}`, 'configuration'),
      new MenuLink('Capacity', `${this.hwType}/logical-libraries-capacity?item_id=${this.itemId}${gq}`, 'capacity'),
    ];

    try {
      const logicalLibraries = await this.repository.getLogicalLibraries(this.itemId || '');
      const LogicalLibraryFolderClass = this.createLogicalLibraryFolder();

      for (const logicalLib of logicalLibraries) {
        menuItems.push(
          new MenuFolder(
            logicalLib.logicalLibraryName,
            `${this.hwType}/logical-library?ids=${logicalLib.logicalLibraryId}&parent_id=${this.itemId}${gq}`,
            this.hwType,
            'logicallibrary',
            logicalLib.logicalLibraryId,
            LogicalLibraryFolderClass as any
          )
        );
      }

    } catch (error) {
      console.error(`[TapeLibraryLogicalLibrariesFolder.getChildren] Error loading logical libraries:`, error);
    }

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}

export class DefaultTapeLibraryLogicalLibrariesFolder extends TapeLibraryLogicalLibrariesFolder {
  protected createLogicalLibraryFolder(): typeof TapeLibraryLogicalLibraryFolder {
    return DefaultTapeLibraryLogicalLibraryFolder as any;
  }
}

export abstract class TapeLibraryLogicalLibraryFolder extends TapeLibrarySubsystemFolder {
  protected repository: TapeLibraryRepository;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.repository = new TapeLibraryRepository();
    this.subsystem = 'logicallibrary';
  }

  protected abstract createDrivesFolder(): typeof TapeLibraryDrivesFolder;

  async getChildren(): Promise<MenuItem[]> {
    const gq = this.groupQuery();
    const menuItems: MenuItem[] = [
      new MenuLink('Configuration', `${this.hwType}/logical-library-configuration?item_id=${this.itemId}${gq}`, 'configuration'),
      new MenuLink('Capacity', `${this.hwType}/logical-library-capacity?item_id=${this.itemId}${gq}`, 'capacity'),
    ];

    try {
      const DrivesFolderClass = this.createDrivesFolder();

      menuItems.push(
        new MenuFolder(
          'Drives',
          `${this.hwType}/logical-library-drives?ids=${this.itemId}${gq}`,
          this.hwType,
          'drive',
          this.itemId,
          DrivesFolderClass as any
        )
      );

      menuItems.push(
        new MenuFolder(
          'Slots',
          `${this.hwType}/logical-library-slots?ids=${this.itemId}${gq}`,
          this.hwType,
          'slot',
          this.itemId,
          TapeLibraryLogicalLibrarySlotsFolder
        )
      );

    } catch (error) {
      console.error(`[TapeLibraryLogicalLibraryFolder.getChildren] Error loading logical library ${this.itemId} structure:`, error);
    }

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}

export class DefaultTapeLibraryLogicalLibraryFolder extends TapeLibraryLogicalLibraryFolder {
  protected createDrivesFolder(): typeof TapeLibraryDrivesFolder {
    return DefaultTapeLibraryDrivesFolder;
  }
}

export abstract class TapeLibraryDrivesFolder extends TapeLibrarySubsystemFolder {
  protected repository: TapeLibraryRepository;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.repository = new TapeLibraryRepository();
    this.subsystem = 'drive';
  }

  protected abstract createDriveItemsFolder(): typeof TapeLibraryDriveItemsFolder;

  async getChildren(): Promise<MenuItem[]> {
    const gq = this.groupQuery();
    const menuItems: MenuItem[] = [
      new MenuLink('Configuration', `${this.hwType}/drives-configuration?item_id=${this.itemId}${gq}`, 'configuration'),
      new MenuLink('Utilization', `${this.hwType}/drives-utilization?item_id=${this.itemId}${gq}`, 'utilization'),
      new MenuLink('Totals', `${this.hwType}/drives-totals?item_id=${this.itemId}${gq}`, 'totals'),
    ];

    try {
      const DriveItemsFolderClass = this.createDriveItemsFolder();

      menuItems.push(
        new MenuFolder(
          'Items',
          `${this.hwType}/drive-items?ids=${this.itemId}${gq}`,
          this.hwType,
          'drive-items',
          this.itemId,
          DriveItemsFolderClass
        )
      );

    } catch (error) {
      console.error(`[TapeLibraryDrivesFolder.getChildren] Error loading drives folder structure:`, error);
    }

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}

export class DefaultTapeLibraryDrivesFolder extends TapeLibraryDrivesFolder {
  protected createDriveItemsFolder(): typeof TapeLibraryDriveItemsFolder {
    return TapeLibraryDriveItemsFolder;
  }
}

export class TapeLibraryDriveItemsFolder extends TapeLibrarySubsystemFolder {
  protected repository: TapeLibraryRepository;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.repository = new TapeLibraryRepository();
    this.subsystem = 'drive';
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = this.groupQuery();
    const menuItems: MenuItem[] = [];

    try {
      const drives = await this.repository.getDrives(this.itemId || '', this.hwType);
      drives.sort((a, b) => a.driveName.localeCompare(b.driveName));

      for (const drive of drives) {
        menuItems.push(
          new MenuLink(
            drive.driveName,
            `${this.hwType}/drive?item_id=${drive.driveId}${gq}`,
            'drive',
            drive.driveId
          )
        );
      }

    } catch (error) {
      console.error(`[TapeLibraryDriveItemsFolder.getChildren] Error loading drives for logical library ${this.itemId}:`, error);
    }

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}
