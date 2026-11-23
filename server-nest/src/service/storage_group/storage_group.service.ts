import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { XormonException } from '@xormon/exception/xormon.exception';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { MenuItem } from '@dto/menuResponse.dto';
import { CreateGroupFolder, StorageGroupDTO } from '@dto/storageGroups.dto';
import { ObjectItem } from '@entity/objectItem.entity';
import { StorageGroup } from '@entity/storageGroup.entity';
import { StorageGroupDevice } from '@entity/storageGroupDevice.entity';
import { GroupFolder } from '@entity/groupFolder.entity';
import { StorageGroupRegex } from '@entity/storageGroupRegex.entity';
import { In, IsNull, Not, Raw, Repository } from 'typeorm';
import { validate } from 'uuid';

@Injectable()
export class StorageGroupService {
  constructor(
    @InjectRepository(StorageGroup) private storageGroupsRepository: Repository<StorageGroup>,
    @InjectRepository(StorageGroupDevice) private storageGroupDevicesRepository: Repository<StorageGroupDevice>,
    @InjectRepository(StorageGroupRegex) private storageGroupRegexRepository: Repository<StorageGroupRegex>,
    @InjectRepository(GroupFolder) private groupFoldersRepository: Repository<GroupFolder>,
    @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>
  ) { }

  async getStorageGroups(userId: number) {
    return await this.storageGroupsRepository.find({
      relations: {
        storage_group_devices: true
      },
      where: {
        user_id: userId,
        group_id: IsNull()
      }
    });
  }

  async getGroupStorageGroups(groupIds: number[]) {
    return await this.storageGroupsRepository.find({
      relations: {
        storage_group_devices: true
      },
      where: {
        group_id: In(groupIds)
      }
    });
  }

  async getStorageGroupsWithRelations(userId: number, groupIds: number[]) {
    return await this.storageGroupsRepository.find({
      relations: {
        storage_group_regex: true,
        storage_group_devices: {
          _item: true
        },
        _group: true
      },
      where: [{
        user_id: userId,
        group_id: IsNull()
      }, {
        group_id: In(groupIds)
      }]
    });
  }

  async findStorageGroupByLabel(label: string) {
    return await this.storageGroupsRepository.findOne({
      where: { label: label },
      relations: {
        _group: true
      }
    });
  }

  async getStorageGroup(storage_group_id: string) {
    return await this.storageGroupsRepository.findOne({
      where: { storage_group_id: storage_group_id },
      relations: {
        storage_group_regex: true,
        storage_group_devices: {
          _item: true
        },
        _group: true
      }
    });
  }

  async getStorageGroupMpath(group_folder_id: string) {
    return (await this.groupFoldersRepository.findOne({
      where: { group_folder_id: group_folder_id },
    }))?.path;
  }

  private async assertUniqueLabel(label: string, group_folder_id: string, group_id: number, user_id: number, storage_group_id?: string) {
    const location = group_folder_id
      ? { group_folder_id }
      : group_id
        ? { group_folder_id: IsNull(), group_id }
        : { group_folder_id: IsNull(), group_id: IsNull(), user_id };
    const duplicate = await this.storageGroupsRepository.exists({
      where: {
        ...location,
        label: Raw(alias => `LOWER(TRIM(${alias})) = LOWER(TRIM(:label))`, { label }),
        storage_group_id: storage_group_id ? Not(storage_group_id) : undefined,
      }
    });
    if (duplicate) {
      throw new XormonException('Storage group with this name already exists in this folder', HttpStatus.CONFLICT);
    }
  }

  async saveStorageGroup(storage_group: StorageGroupDTO, user_id?: number) {

    const folder = validate(storage_group.group_folder_id) ? await this.getFolder(storage_group.group_folder_id) : null;
    const group_id = storage_group.group_id ? storage_group.group_id : folder ? folder.group_id : null;
    await this.assertUniqueLabel(storage_group.label, folder ? storage_group.group_folder_id : null, group_id, user_id);
    const sgroup = await this.storageGroupsRepository.save({
      label: storage_group.label,
      description: storage_group.description,
      user_id: group_id ? undefined : user_id ? user_id : undefined,
      group_id: group_id,
      group_folder_id: !folder ? null : storage_group.group_folder_id || null,
    });

    if (storage_group.devices && storage_group.devices.length >= 1) {
      const devices = await this.objectItemsRepository.find({ where: { subsystem: 'device', item_id: In(storage_group.devices) } });
      const sgroupDevices = devices.map((device) => {
        return {
          storage_group_id: sgroup.storage_group_id,
          item_id: device.item_id,
        };
      });
      await this.storageGroupDevicesRepository.save(sgroupDevices);
    }

    if (storage_group.regex && storage_group.regex.length >= 1) {
      const sgroupRegex = storage_group.regex.map((regex) => {
        return {
          storage_group_id: sgroup.storage_group_id,
          regex: regex,
        };
      });
      await this.storageGroupRegexRepository.save(sgroupRegex);
    }

    return await this.getStorageGroup(sgroup.storage_group_id);
  }

  async updateStorageGroup(storage_group_id: string, storage_group: Partial<StorageGroupDTO>, user_id: number, groupIds: number[]) {

    const folder = validate(storage_group.group_folder_id) ? await this.getFolder(storage_group.group_folder_id) : null;
    const group_id = storage_group.group_id ? storage_group.group_id : folder ? folder.group_id : null;
    const label = storage_group.label ?? (await this.storageGroupsRepository.findOneBy({ storage_group_id }))?.label;
    await this.assertUniqueLabel(label, folder ? storage_group.group_folder_id : null, group_id, user_id, storage_group_id);

    const sgroup = await this.storageGroupsRepository.save({
      storage_group_id: storage_group_id,
      label: storage_group.label,
      description: storage_group.description,
      group_id: group_id,
      group_folder_id: !folder ? null : storage_group.group_folder_id || null,
      user_id: group_id ? null : user_id,
    });

    if (storage_group.devices && storage_group.devices.length >= 1) {
      const existingIds = (await this.storageGroupDevicesRepository.findBy({ storage_group_id: sgroup.storage_group_id })).map(device => device.item_id);
      const visibleIds = new Set((await ACLCheck.filterMenuItems(groupIds, existingIds.map(item_id => ({ itemId: item_id }) as MenuItem))).map(item => item.itemId));
      const hiddenIds = existingIds.filter(item_id => !visibleIds.has(item_id));
      const devices = await this.objectItemsRepository.find({ where: { subsystem: 'device', item_id: In([...new Set([...storage_group.devices, ...hiddenIds])]) } });
      const sgroupDevices = devices.map((device) => {
        return {
          storage_group_id: sgroup.storage_group_id,
          item_id: device.item_id,
        };
      });
      await this.storageGroupDevicesRepository.delete({ storage_group_id: sgroup.storage_group_id });
      await this.storageGroupDevicesRepository.save(sgroupDevices);
    }

    if (storage_group.regex && storage_group.regex.length >= 1) {
      const sgroupRegex = storage_group.regex.map((regex) => {
        return {
          storage_group_id: sgroup.storage_group_id,
          regex: regex,
        };
      });
      await this.storageGroupRegexRepository.delete({ storage_group_id: sgroup.storage_group_id });
      await this.storageGroupRegexRepository.save(sgroupRegex);
    }

    return await this.getStorageGroup(sgroup.storage_group_id);
  }

  async checkStorageGroupOwner(storage_group_id: string, user_id: number, groupIds: number[]) {
    const sg = await this.storageGroupsRepository.findOneBy([
      { storage_group_id: storage_group_id, user_id: user_id, group_id: IsNull() },
      { storage_group_id: storage_group_id, group_id: In(groupIds) }
    ])
    return sg ? true : false;
  }

  async deleteStorageGroup(storage_group_id: string) {
    return await this.storageGroupsRepository.delete(storage_group_id);
  }

  async regex(regex: string[]) {
    if (regex.length === 0) {
      return [];
    }
    let regexRule: string;
    for (const regexItem of regex) {
      if (!regexRule) {
        regexRule = "(object_items.label ~ '" + regexItem + "'";
      } else {
        regexRule += " OR object_items.label ~ '" + regexItem + "'";
      }
    }
    regexRule += ')';

    return await this.objectItemsRepository
      .createQueryBuilder('object_items')
      .where("object_items.subsystem = 'DEVICE' AND " + regexRule)
      .getMany();
  }

  async buildStorageGroupsTree(group_ids?: number[], user_id?: number, isGroupedGroupFolder: boolean = false): Promise<MenuItem[]> {
    const tree = await this.groupFoldersRepository.manager.getTreeRepository(GroupFolder).findTrees();
    return this.transformFolderTreeToMenuItems(tree.filter((v => (group_ids ? group_ids.includes(v.group_id) : !v.group_id && v.user_id === user_id) && v.class === "storage")), isGroupedGroupFolder);
  }

  async getGroupRootGRoupFolders(group_ids: number[]): Promise<GroupFolder[]> {
    return await this.groupFoldersRepository.find({
      where: {
        group_id: In(group_ids),
        parent: IsNull(),
        class: "storage"
      },
      relations: ['children']
    });
  }

  transformFolderTreeToMenuItems(tree: GroupFolder[], isGroupedGroupFolder: boolean = false): MenuItem[] {
    return tree.map(folder => {
      const menuItem: MenuItem = {
        title: folder.label,
        url: '/api/menu/v1/folder/sgroup/' + folder.group_folder_id,
        itemId: folder.group_folder_id,
        isGroupFolder: true,
        isGroupedGroupFolder: isGroupedGroupFolder
      };

      if (folder.children && folder.children.length > 0) {
        menuItem.children = this.transformFolderTreeToMenuItems(folder.children, isGroupedGroupFolder);
      }

      return menuItem;
    });
  }

  async getFoldersPaths(): Promise<Record<string, string>> {
    const folders = await this.groupFoldersRepository.manager.getTreeRepository(GroupFolder).findTrees({
      relations: ["_group"],
      depth: 999
    });

    const pathMap: { [parent_id: string]: string } = {}
    const recursiveBuildPath = (folder: GroupFolder): void => {
      const splitGroups = folder.path.split('.').filter((v) => v !== '');
      if (splitGroups.length > 1) {
        const lastParentId = splitGroups[splitGroups.length - 2];
        if (pathMap[lastParentId]) {
          pathMap[folder.group_folder_id] = pathMap[lastParentId] + '/' + folder.label;
        }
      } else {
        if (folder._group) {
          pathMap[folder.group_folder_id] = "/" + folder._group.name + '/' + folder.label;
        } else {
          pathMap[folder.group_folder_id] = "/" + folder.label;
        }
      }

      for (const child of folder.children) {
        recursiveBuildPath(child);
      }
    }

    for (const folder of folders) {
      recursiveBuildPath(folder);
    }

    return pathMap;
  }

  fillFolderTreeWithGroups(tree: MenuItem[], groups: StorageGroup[], isGroupedGroup: boolean = false): MenuItem[] {
    const groupById: Record<string, MenuItem[]> = {};
    for (const group of groups) {
      if (!groupById[group.group_folder_id]) {
        groupById[group.group_folder_id] = []
      }
      groupById[group.group_folder_id].push({
        title: group.label,
        url: '/api/menu/v1/folder/sgroup/' + group.storage_group_id,
        itemId: group.storage_group_id,
        isDefault: true,
        isStorageGroup: true,
      });
    }

    const fillFolder = (folder: MenuItem): MenuItem => {
      if (folder.children) {
        folder.children = folder.children.map(fillFolder);
      }
      if (groupById[folder.itemId]) {
        folder.children = folder.children || [];
        folder.children.push(...groupById[folder.itemId].sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })));
        delete groupById[folder.itemId];
      }
      if (folder.children) {
        folder.children.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
      }
      return folder;
    };

    return tree.map(fillFolder)
  }

  async getFoldersTree(user_id?: number, groupIds?: number[]): Promise<GroupFolder[]> {
    let trees = await this.groupFoldersRepository.manager.getTreeRepository(GroupFolder).findTrees();
    if (groupIds && groupIds.length) {
      trees = trees.filter((tree) => groupIds.includes(tree.group_id));
    } else if (user_id) {
      trees = trees.filter((tree) => tree.user_id === user_id && !tree.group_id);
    }

    return this.filterFolderTree(trees);
  }

  filterFolderTree(folders: GroupFolder[]): GroupFolder[] {
    folders = folders.filter((folder) => folder.class === "storage");
    for (const folder of folders) {
      folder.user_id = undefined;
      folder.group_id = undefined;
      if (folder.children && folder.children.length >= 1) {
        folder.children = this.filterFolderTree(folder.children);
      }
    }
    return folders;
  }

  async getFolder(folder_id: string): Promise<GroupFolder> {
    return await this.groupFoldersRepository.findOne({
      where: { group_folder_id: folder_id },
    });
  }

  async createFolder(folder: CreateGroupFolder, user_id?: number): Promise<GroupFolder> {
    const parentFolder = folder.parent ? await this.getFolder(folder.parent) : null;
    const newFolder = this.groupFoldersRepository.create({
      label: folder.label,
      parent: parentFolder,
      user_id: user_id ? user_id : undefined,
      group_id: folder.group_id ? folder.group_id : parentFolder ? parentFolder.group_id : null,
    });
    return await this.groupFoldersRepository.save(newFolder);
  }

  async updateFolder(folder_id: string, folder: Partial<CreateGroupFolder>, user_id?: number): Promise<GroupFolder> {
    const existingFolder = await this.getFolder(folder_id);
    if (!existingFolder) {
      throw new Error('Folder not found');
    }
    existingFolder.label = folder.label || existingFolder.label;
    return await this.groupFoldersRepository.save(existingFolder);
  }

  async deleteFolder(folder_id: string): Promise<void> {

    //need to cascade delete all folders children and all storage groups in this folder
    const folder = await this.getFolder(folder_id);
    if (!folder) {
      throw new Error('Folder not found');
    }
    await this.groupFoldersRepository.delete({ group_folder_id: folder_id });
  }
}
