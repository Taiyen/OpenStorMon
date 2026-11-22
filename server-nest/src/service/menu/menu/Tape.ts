import { getDataSource } from '@xormon/config/dataSource';
import { User } from '@xormon/service/users/User';
import { ServerGroup } from '@entity/serverGroup.entity';
import { Request } from 'express';
import { getGroupFoldersMenu, UniversalGroupAbstractFolder } from './AbstractMenu';
import { MenuItem, MenuLink, MenuFolder, Newable } from '@dto/menuResponse.dto';
import { TapeLibraryRepository } from './tapelibrary/repositories/TapeLibraryRepository';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { In } from 'typeorm';
import { Tape as TapeConfig } from '@xormon/service/metrics/class/Tape';

// Export Tape-related pages
export * from './tapelibrary/pages/TapeHealthstatusPage';
export * from './tapelibrary/pages/TapeConfigurationPage';

type FolderResolverRef = {
  modulePath: string;
  exportName: string;
};

const TAPE_LIBRARY_FOLDER_REGISTRY: Partial<Record<HwTypeKey, FolderResolverRef>> = {
  [HwTypeKey.IBMTS2900]: { modulePath: './Ibmts2900', exportName: 'Ibmts2900LibraryFolder' },
  [HwTypeKey.IBMTS3500]: { modulePath: './Ibmts3500', exportName: 'Ibmts3500LibraryFolder' },
  [HwTypeKey.IBMTS4300]: { modulePath: './Ibmts4300', exportName: 'Ibmts4300LibraryFolder' },
  [HwTypeKey.IBMTS4500]: { modulePath: './Ibmts4500', exportName: 'Ibmts4500LibraryFolder' },
  [HwTypeKey.QUANTUMSCALAR]: { modulePath: './QuantumScalar', exportName: 'QuantumscalarLibraryFolder' },
  [HwTypeKey.CYBERNETICSVTL]: { modulePath: './CyberneticsVtl', exportName: 'CyberneticsvtlLibraryFolder' },
};

const ensureTapeLibraryRegistryCoverage = (): void => {
  const missing = TapeConfig.supportedHwTypes.filter((hwType) => !TAPE_LIBRARY_FOLDER_REGISTRY[hwType]);
  if (missing.length > 0) {
    throw new Error(`Missing tape folder registry for hw_type(s): ${missing.join(', ')}`);
  }
};

const resolveLibraryFolderClassByHwType = (hwType: string): Newable<any> => {
  const fallbackModule = require('./tapelibrary/folders/library/TapeLibraryFolder');
  const fallbackFolder = fallbackModule.TapeLibraryFolder;
  const resolver = TAPE_LIBRARY_FOLDER_REGISTRY[hwType as HwTypeKey];

  if (!resolver) {
    console.warn(`[TapeRootFolder] Unknown hwType: ${hwType}, using default`);
    return fallbackFolder;
  }

  const module = require(resolver.modulePath);
  return module[resolver.exportName] || fallbackFolder;
};

/**
 * Unified Tape Root Folder that combines all tape library hardware types
 * This replaces individual HW-specific root folders to provide a flat menu structure
 */
export class TapeRootFolder extends UniversalGroupAbstractFolder {
  protected repository: TapeLibraryRepository;

  constructor(hwType?: string, subsystem?: string, itemId?: string, request?: any) {
    super(itemId, request);
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  private async loadAllTapeDevices() {
    const devices = await this.objectItemsRepository.find({
      relations: {
        hw_type_entity: true,
        parents: {
          _parent: true
        }
      },
      where: {
        subsystem: 'device',
        hw_type: In(TapeConfig.supportedHwTypes)
      }
    });
    devices.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    return devices;
  }

  private buildDeviceFolder(device: { label: string; hw_type: string; item_id: string }): MenuFolder {
    const folderClass = resolveLibraryFolderClassByHwType(device.hw_type);
    return new MenuFolder(
      device.label,
      `${device.hw_type}/library?ids=${device.item_id}`,
      device.hw_type,
      'device',
      device.item_id,
      folderClass
    );
  }

  async getChildren(request?: Request): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];
    try {
      ensureTapeLibraryRegistryCoverage();
      const devices = await this.loadAllTapeDevices();

      const { groupItems, filterIds } = await getGroupFoldersMenu(
        this.request ?? request,
        'hw_type/tape/group',
        'group',
        TapeGroupFolder,
        'tape',
        undefined
      );

      if (devices.length >= 1) {
        menuItems.push(
          new MenuLink('Health Status', 'tape/health-status', 'healthstatus'),
          new MenuLink('Configuration', 'tape/configuration', 'configuration')
        );
      }

      menuItems.push(...groupItems);

      for (const device of devices.filter(d => !filterIds.has(d.item_id))) {
        menuItems.push(this.buildDeviceFolder(device));
      }

    } catch (error) {
      console.error('[TapeRootFolder.getChildren] Error loading tape devices:', error);
    }

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}

export class TapeGroupFolder extends UniversalGroupAbstractFolder {
  subsystem: string = 'group';
  serverGroupsRepository = getDataSource().getRepository(ServerGroup);

  async getChildren(request?: Request): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];
    const user = await User.getUserByRequest(this.request ?? request, true);
    const groupIds = user?.groups?.map((group) => group.group_id) || [];
    const sGroup = await this.serverGroupsRepository.findOne({
      where: [{
        server_group_id: this.itemId,
        server_group_items: {
          isPrimary: true
        },
        user_id: user?.user_id
      }, {
        server_group_id: this.itemId,
        server_group_items: {
          isPrimary: true
        },
        group_id: In(groupIds)
      }],
      relations: {
        server_group_items: {
          _item: true
        }
      }
    });

    if (!sGroup) {
      this.children = menuItems;
      return menuItems;
    }

    menuItems.push(
      new MenuLink('Health Status', `tape/health-status?group_id=${this.itemId}`, 'healthstatus'),
      new MenuLink('Configuration', `tape/configuration?group_id=${this.itemId}`, 'configuration')
    );

    for (const { _item: item } of sGroup.server_group_items) {
      const folderClass = resolveLibraryFolderClassByHwType(item.hw_type);
      menuItems.push(new MenuFolder(
        item.label,
        `${item.hw_type}/library?ids=${item.item_id}&group_id=${this.itemId}`,
        item.hw_type,
        'device',
        item.item_id,
        folderClass
      ));
    }

    this.children = menuItems;
    return menuItems;
  }
}
