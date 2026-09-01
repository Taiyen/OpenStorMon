import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { CreateCustomGroupDTO, CreateCustomGroupFolder, CustomGroupItemGroup, ParentTag, UpdateCustomGroupDTO } from '@xormon/common/customGroup.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { CustomGroup } from '@xormon/entity/customGroup.entity';
import { CustomGroupFolder } from '@xormon/entity/customGroupFolder.entity';
import { ItemGroup } from '@xormon/entity/itemGroup.entity';
import { ItemGroupItem } from '@xormon/entity/itemGroupItem.entity';
import { ItemGroupParent } from '@xormon/entity/itemGroupParent.entity';
import { ItemGroupParentTag } from '@xormon/entity/itemGroupParentTag.entity';
import { ItemGroupRegexParent } from '@xormon/entity/itemGroupRegexParent.entity';
import { ItemGroupTag } from '@xormon/entity/itemGroupTag.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { San, Storage } from '@xormon/service/metrics/Classes';
import { FindOptionsWhere, In, IsNull, Repository, TreeRepository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { CustomGroupWrapper } from './CustomGroupWrapper';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { CustomGroupFavorite } from '@xormon/entity/customGroupFavorite.entity';
import { User } from '../users/User';
import { MenuItem } from '@xormon/common/menuResponse.dto';
import { ItemGroupWrapper } from './ItemGroupWrapper';

interface CustomGroupFolderItem {
  label: string;
  custom_group_folder_id: string;
  parent: string;
  path: string;
  children?: CustomGroupFolderItem[]
}

interface SearchParams {
  hwType?: string;
  subsystem?: string;
  search?: string;
  page?: number;
}

@Injectable()
export class CustomGroupService {
  constructor(
    @InjectRepository(CustomGroup) private customGroupsRepository: Repository<CustomGroup>,
    @InjectRepository(CustomGroupFolder) private customGroupFoldersRepository: TreeRepository<CustomGroupFolder>,
    @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
    @InjectRepository(CustomGroupFavorite) private customGroupFavoriteRepository: Repository<CustomGroupFavorite>,
  ) { }

  async getCustomGroups(folder: CustomGroupFolder, userId?: number, groupIds?: number[]): Promise<CustomGroup[]> {
    return await this.customGroupsRepository.findBy({
      custom_group_folder_id: folder ? folder.custom_group_folder_id : IsNull(),
      user_id: userId && !groupIds ? userId : undefined,
      group_id: groupIds ? In(groupIds) : folder ? undefined : IsNull(),
    });
  }

  async getAllFolders(): Promise<CustomGroupFolderItem[]> {
    const trees = await this.customGroupFoldersRepository.findTrees();
    let folders: CustomGroupFolderItem[] = [];
    for (const tree of trees) {
      folders = folders.concat(this.getFolderChildren(tree, null, ''));
    }
    return folders;
  }

  getFolderChildren(folder, parent: string, parentPath: string): CustomGroupFolderItem[] {
    let folders: CustomGroupFolderItem[] = [];
    parentPath += parentPath.length == 0 ? folder.label : '/' + folder.label;
    if (folder.children && folder.children.length >= 1) {
      for (const child of folder.children) {
        folders = folders.concat(this.getFolderChildren(child, folder.custom_group_folder_id, parentPath));
      }
    }
    folders.push({
      label: folder.label,
      custom_group_folder_id: folder.custom_group_folder_id,
      parent: parent,
      path: parentPath,
    });
    return folders;
  }

  getFolderParentPath(folder): string {
    let parentPath = '/' + folder.label;
    if (folder.parent) {
      parentPath += this.getFolderParentPath(folder.parent);
    }
    return parentPath;
  }

  async updateCustomGroupFolder(custom_group_folder_id: string, custom_group_folder: CreateCustomGroupFolder): Promise<Boolean> {
    let updated = null;
    if (custom_group_folder.parent) {
      const parent = await this.customGroupFoldersRepository.findOneBy({ custom_group_folder_id: custom_group_folder.parent });
      if (parent) {
        updated = await this.customGroupFoldersRepository.save({
          custom_group_folder_id: custom_group_folder_id,
          label: custom_group_folder.label,
          parent: parent,
        });
        return updated.custom_group_folder_id ? true : false;
      }
    }
    updated = await this.customGroupFoldersRepository.save({
      custom_group_folder_id: custom_group_folder_id,
      label: custom_group_folder.label,
    });
    return updated.custom_group_folder_id ? true : false;
  }

  async getFolders(parent: CustomGroupFolder): Promise<CustomGroupFolder[]> {
    const folder = await getDataSource().getTreeRepository(CustomGroupFolder).findDescendantsTree(parent);
    return folder.children;
  }

  async getFoldersTree(user_id?: number, groupIds?: number[]): Promise<Array<CustomGroupFolder>> {
    let trees = await getDataSource().getTreeRepository(CustomGroupFolder).findTrees();
    if (groupIds) {
      trees = trees.filter((tree) => groupIds.includes(tree.group_id));
    } else if (user_id) {
      trees = trees.filter((tree) => tree.user_id === user_id && tree.group_id == null);
    }
    return this.filterFolderTree(trees);
  }

  filterFolderTree(folders: CustomGroupFolder[]): CustomGroupFolder[] {
    for (const folder of folders) {
      folder.user_id = undefined;
      folder.group_id = undefined;
      if (folder.children && folder.children.length >= 1) {
        folder.children = this.filterFolderTree(folder.children);
      }
    }
    return folders;
  }

  async getRootFolders(userId?: number, groupIds?: number[]): Promise<CustomGroupFolder[]> {
    const roots = await getDataSource().getTreeRepository(CustomGroupFolder).findRoots();

    if (userId && !groupIds) {
      return roots.filter((root) => root.user_id === userId && root.group_id == null);
    } else if (groupIds) {
      return roots.filter((root) => groupIds.includes(root.group_id));
    }

    return await getDataSource().getTreeRepository(CustomGroupFolder).findRoots();
  }

  async getFolder(custom_group_folder_id: string): Promise<CustomGroupFolder> {
    const folder = await this.customGroupFoldersRepository.findOneBy({ custom_group_folder_id: custom_group_folder_id });
    return await getDataSource().getTreeRepository(CustomGroupFolder).findAncestorsTree(folder);
  }

  async saveFolder(folder: CreateCustomGroupFolder, userId?: number): Promise<CustomGroupFolder> {
    if (folder.parent) {
      const parent = await this.getFolder(folder.parent);
      if (parent) {
        return await this.customGroupFoldersRepository.save({
          parent: parent,
          label: folder.label,
          user_id: userId ? userId : null,
          group_id: parent.group_id ? parent.group_id : undefined,
        });
      }
    }
    return await this.customGroupFoldersRepository.save({
      label: folder.label,
      user_id: userId ? userId : null,
      group_id: folder.group_id ? folder.group_id : null,
    });
  }

  async deleteFolder2(custom_group_folder_id: string): Promise<Boolean> {
    const deleted = await this.customGroupFoldersRepository.delete({ custom_group_folder_id: custom_group_folder_id });
    return deleted.affected === 1 ? true : false;
  }

  async deleteFolder(custom_group_folder_id: string): Promise<Boolean> {
    const folder = await this.customGroupFoldersRepository.findOneBy({ custom_group_folder_id: custom_group_folder_id });
    const deleted = await this.customGroupFoldersRepository.remove(folder);
    return deleted ? true : false;
  }

  async getParentsFolders(parent: CustomGroupFolder): Promise<CustomGroupFolder> {
    return await getDataSource().getTreeRepository(CustomGroupFolder).findAncestorsTree(parent);
  }

  async getParentsIds(parent: CustomGroupFolder): Promise<string[]> {
    return this.findInParent(await this.getParentsFolders(parent));
  }

  findInParent(parent: CustomGroupFolder) {
    let ids: string[] = [parent.custom_group_folder_id];
    if (parent.parent) {
      ids = ids.concat(this.findInParent(parent.parent));
    }
    return ids;
  }

  async getPath(custom_group_folder: CustomGroupFolder) {
    const folder = await this.getParentsFolders(custom_group_folder);
    if (folder) {
      let path = await this.findNextPath(folder);
      return '/' + path.split('/').reverse().join('/');
    } else {
      return '/';
    }
  }

  async findNextPath(folder: CustomGroupFolder) {
    let path = folder.label;
    if (folder.parent) {
      path += '/' + (await this.findNextPath(folder.parent));
    }
    return path;
  }

  //async getCustomGroupFolders(parent: string): Promise<CustomGroupFolders[]> {
  //  return (await parent)
  //    ? this.customGroupFoldersRepository.find({ parent: parent })
  //    : this.customGroupFoldersRepository.find({ parent: null });
  //}

  //async getAllFolders(): Promise<CustomGroupFolders[]> {
  //  return await this.customGroupFoldersRepository.find();
  //}

  //async getPath(custom_group_folder_id: string) {
  //  const folder = await this.customGroupFoldersRepository.findOne({ custom_group_folder_id: custom_group_folder_id });
  //  if (folder.parent) {
  //    const path = await this.getPath(folder.parent);
  //    return folder.label + '/' + path;
  //  } else {
  //    return folder.label;
  //  }
  //}

  async getItems(item_ids: string[]): Promise<ObjectItem[]> {
    return await this.objectItemsRepository.findByIds(item_ids);
  }

  async getAllCustomGroups(userId: number, groupIds: number[]): Promise<CustomGroup[]> {
    return await this.customGroupsRepository.find({
      relations: {
        custom_group_folder: true,
        groups: {
          items: {
            _item: true,
          },
          parents: {
            _item: true,
          },
          regex_parents: true,
          tags: {
            _tag: true,
          },
          parent_tags: {
            _tag: true,
          },
        },
      },
      where: [{
        user_id: userId,
        group_id: IsNull()
      }, {
        group_id: In(groupIds)
      }]
    });
  }

  async saveCustomGroup(custom_group: CreateCustomGroupDTO, user_id?: number): Promise<CustomGroup> {
    let savedCustomGroup: CustomGroup;
    await getDataSource().transaction(async (transactionalEntityManager) => {
      const cgId = uuidv4();

      if (custom_group.custom_group_folder_id) {
        const folder = await transactionalEntityManager
          .getRepository(CustomGroupFolder)
          .findOneBy({ custom_group_folder_id: custom_group.custom_group_folder_id });
        if (folder) {
          savedCustomGroup = await transactionalEntityManager.getRepository(CustomGroup).save({
            custom_group_id: cgId,
            custom_group_folder: folder,
            class: custom_group.class,
            hw_type: custom_group.hw_type,
            subsystem: custom_group.subsystem,
            label: custom_group.label,
            user_id: user_id ? user_id : null,
            group_id: folder.group_id ? folder.group_id : null,
          });
        } else {
          console.warn('[SaveCustomGroup] CG Folder ' + custom_group.custom_group_folder_id + ' not found');
        }
      } else {
        savedCustomGroup = await transactionalEntityManager.getRepository(CustomGroup).save({
          custom_group_id: cgId,
          class: custom_group.class,
          hw_type: custom_group.hw_type,
          subsystem: custom_group.subsystem,
          label: custom_group.label,
          user_id: user_id ? user_id : null,
          group_id: custom_group.group_id ? custom_group.group_id : null,
        });
      }

      for (const group of custom_group.groups) {
        await ItemGroupWrapper.saveItemGroup(group, undefined, cgId, transactionalEntityManager);
      }

    });
    return savedCustomGroup;
  }

  async updateCustomGroup(custom_group_id: string, custom_group: Partial<UpdateCustomGroupDTO>, user_id: number): Promise<Boolean> {
    let updated = false;
    try {
      await getDataSource().transaction(async (transactionalEntityManager) => {
        if (custom_group.custom_group_folder_id) {
          const folder = await transactionalEntityManager
            .getRepository(CustomGroupFolder)
            .findOneBy({ custom_group_folder_id: custom_group.custom_group_folder_id });
          delete custom_group.custom_group_folder_id;
          if (folder) {
            const saved = await transactionalEntityManager.getRepository(CustomGroup).update(custom_group_id, {
              custom_group_folder: folder,
              class: custom_group.class,
              hw_type: custom_group.hw_type,
              subsystem: custom_group.subsystem,
              label: custom_group.label,
              group_id: folder.group_id ? folder.group_id : null,
              user_id: !folder.group_id ? user_id : null,
            });
            if (saved.affected === 1) {
              updated = true;
            }
          }
        } else if (custom_group.hasOwnProperty('custom_group_folder_id') && custom_group.custom_group_folder_id === null) {
          delete custom_group.custom_group_folder_id;
          const saved = await transactionalEntityManager.getRepository(CustomGroup).update(custom_group_id, {
            custom_group_folder: null,
            class: custom_group.class,
            hw_type: custom_group.hw_type,
            subsystem: custom_group.subsystem,
            label: custom_group.label,
            group_id: custom_group.group_id ? custom_group.group_id : null,
            user_id: !custom_group.group_id && !custom_group.custom_group_folder_id ? user_id : null,
          });
          if (saved.affected === 1) {
            updated = true;
          }
        } else {
          const saved = await transactionalEntityManager.getRepository(CustomGroup).update(custom_group_id, {
            class: custom_group.class,
            hw_type: custom_group.hw_type,
            subsystem: custom_group.subsystem,
            label: custom_group.label,
            group_id: custom_group.group_id ? custom_group.group_id : null,
          });
          if (saved.affected === 1) {
            updated = true;
          }
        }

        //await transactionalEntityManager.getRepository(ItemGroup).delete({custom_group_id: custom_group_id, item_group_id: Not(In(custom_group.groups.map(group => group.item_group_id)))});
        await transactionalEntityManager.getRepository(ItemGroup).delete({ custom_group_id: custom_group_id });

        for (const group of custom_group.groups) {
          // update item group
          await ItemGroupWrapper.saveItemGroup(group, group.item_group_id, custom_group_id, transactionalEntityManager);
        }

      });
    } catch (e) {
      console.error(e);
      return false;
    }
    return updated;
  }

  async getCustomGroup(custom_group_id: string): Promise<CustomGroup> {
    return await this.customGroupsRepository.findOne({
      where: {
        custom_group_id: custom_group_id,
      },
      relations: {
        custom_group_folder: true,
        groups: {
          items: {
            _item: true,
          },
          parents: {
            _item: true,
          },
          regex_parents: true,
          tags: {
            _tag: true,
          },
          parent_tags: {
            _tag: true,
          },
        },
      },
    });
  }

  async deleteCustomGroup(custom_group_id: string): Promise<Boolean> {
    const deleted = await this.customGroupsRepository.delete({ custom_group_id: custom_group_id });
    return deleted.affected === 1 ? true : false;
  }

  // async regex(hwType: string, subsystem: string, regex: string[]) {
  //   if (regex.length === 0) {
  //     return [];
  //   }
  //   let regexRule: string;
  //   for (const regexItem of regex) {
  //     if (!regexRule) {
  //       regexRule = "(object_items.label ~ '" + regexItem + "'";
  //     } else {
  //       regexRule += " OR object_items.label ~ '" + regexItem + "'";
  //     }
  //   }
  //   regexRule += ')';

  //   if (hwType === 'storage') {
  //     const hwTypes = Object.keys(Storage.technology);
  //     return await this.objectItemsRepository
  //       .createQueryBuilder('object_items')
  //       .where('object_items.hw_type IN (:...hwTypes) AND object_items.subsystem = :subsystem AND ' + regexRule, {
  //         hwTypes: hwTypes,
  //         subsystem: subsystem,
  //       })
  //       .getMany();
  //   } else {
  //     return await this.objectItemsRepository
  //       .createQueryBuilder('object_items')
  //       .where('object_items.hw_type = :hwType AND object_items.subsystem = :subsystem AND ' + regexRule, {
  //         hwType: hwType,
  //         subsystem: subsystem,
  //       })
  //       .getMany();
  //   }
  // }

  async getObjectItemsByIds(item_ids: string[]) {
    return await this.objectItemsRepository.findByIds(item_ids);
  }

  async search(params: SearchParams) {
    let items = this.objectItemsRepository.createQueryBuilder();
    let filtered = 0;
    if (params.hwType) {
      if (params.hwType === 'storage') {
        const hwTypes = Object.keys(Storage.technology);
        items =
          filtered == 0
            ? items.where('hw_type IN (:...hwTypes)', { hwTypes: hwTypes })
            : items.andWhere('hw_type IN (:...hwTypes)', { hwTypes: hwTypes });
      } else if (params.hwType === 'san') {
        const hwTypes = Object.keys(San.technology);
        items =
          filtered == 0
            ? items.where('hw_type IN (:...hwTypes)', { hwTypes: hwTypes })
            : items.andWhere('hw_type IN (:...hwTypes)', { hwTypes: hwTypes });
      } else {
        items =
          filtered == 0
            ? items.where('hw_type = :hw_type', { hw_type: params.hwType })
            : items.andWhere('hw_type = :hw_type', { hw_type: params.hwType });
      }
      filtered++;
    }
    if (params.subsystem) {
      items =
        filtered == 0
          ? items.where('subsystem = :subsystem', { subsystem: params.subsystem })
          : items.andWhere('subsystem = :subsystem', { subsystem: params.subsystem });
      filtered++;
    }
    if (params.search) {
      items =
        filtered == 0
          ? items.where('label LIKE :label', { label: `%${params.search}%` })
          : items.andWhere('label LIKE :label', { label: `%${params.search}%` });
      filtered++;
    }

    return await items.orderBy('label', 'ASC').getMany();
  }

  async findParents(item_ids: string[]) {
    let dbArray = "('', ";
    for (const [i, value] of item_ids.entries()) {
      if (i === item_ids.length - 1) {
        dbArray += "'" + value + "')";
      } else {
        dbArray += "'" + value + "',";
      }
    }
    const parents = await getDataSource().query(
      'select ir.child as child, oi.item_id as parent, oi.label from item_relations ir inner join object_items oi on ir.parent = oi.item_id WHERE ir.child IN ' +
      dbArray
    );

    let parentDict = {};
    for (const parent of parents) {
      if (parentDict[parent.child]) {
        parentDict[parent.child].push({
          item_id: parent.parent,
          label: parent.label,
        });
      } else {
        parentDict[parent.child] = [];
        parentDict[parent.child].push({
          item_id: parent.parent,
          label: parent.label,
        });
      }
    }

    return parentDict;
  }

  async checkCustomGroupOwner(customGroupId: string, userId: number, groupIds: number[]) {
    let where: FindOptionsWhere<CustomGroup>[] = [
      {
        custom_group_id: customGroupId,
        user_id: userId,
      },
    ];
    if (groupIds) {
      where.push({
        custom_group_id: customGroupId,
        group_id: In(groupIds),
      });
    }
    return (
      (await this.customGroupsRepository.findOne({
        where: where,
      })) !== null
    );
  }

  async checkCustomGroupFolderOwner(customGroupFolderId: string, userId: number, groupIds: number[]) {
    let where: FindOptionsWhere<CustomGroupFolder>[] = [
      {
        custom_group_folder_id: customGroupFolderId,
        user_id: userId,
      },
    ];
    if (groupIds) {
      where.push({
        custom_group_folder_id: customGroupFolderId,
        group_id: In(groupIds),
      });
    }
    return (
      (await this.customGroupFoldersRepository.findOne({
        where: where,
      })) !== null
    );
  }

  async getDashboardCustomGroups(userId?: number, groupIds?: number[]): Promise<CustomGroup[]> {
    const customGroups = await this.customGroupsRepository.find({
      where: [
        {
          user_id: userId,
          favorites: {
            user_id: userId,
          },
        },
        {
          group_id: In(groupIds),
          favorites: {
            user_id: userId,
          },
        },
      ],
      relations: {
        favorites: true,
      },
    });

    return customGroups.filter((cg) => CustomGroupWrapper.checkCustomGroupHeatmap(cg.class as ClassKey, cg.subsystem));
  }

  async checkFavoriteCustomGroup(customGroupId: string, userId: number): Promise<boolean> {
    return (
      (await this.customGroupsRepository.findOne({
        where: {
          custom_group_id: customGroupId,
          favorites: {
            user_id: userId,
          },
        },
        relations: {
          favorites: true,
        },
      })) !== null
    );
  }

  async setFavoriteCustomGroup(customGroupId: string, userId: number): Promise<boolean> {
    return (await this.customGroupFavoriteRepository.save({
      custom_group_id: customGroupId,
      user_id: userId
    })).user_id !== undefined
  }

  async deleteFavoriteCustomGroup(customGroupId: string, userId: number): Promise<boolean> {
    return (await this.customGroupFavoriteRepository.delete({
      custom_group_id: customGroupId,
      user_id: userId
    })).affected === 1
  }

  async getCustomGroupDashboardFolder(userId: number): Promise<MenuItem[]> {
    const user = await User.getUserById(userId, true);

    let items: MenuItem[] = [];
    const customGroups = await this.getDashboardCustomGroups(user.user_id, user.groups.map(g => g.group_id));
    customGroups.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    for (const customGroup of customGroups) {
      items.push({
        isLeaf: true,
        itemId: customGroup.custom_group_id,
        pageType: 'heatmap',
        url: '/api/custom_group/v1/menu/item/' + customGroup.custom_group_id + "/dashboard",
        title: customGroup.label,
      });
    }

    return items;
  }
}
