import { GroupFolder } from '@entity/groupFolder.entity';
import { ServerGroup } from '@entity/serverGroup.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { CreateGroupFolder } from '@dto/storageGroups.dto';

@Injectable()
export class FolderGroupService {
  constructor(
    @InjectRepository(GroupFolder) private folderGroupsRepository: Repository<GroupFolder>,
  ) { }

  async getFolder(folder_id: string): Promise<GroupFolder> {
    return await this.folderGroupsRepository.findOne({
      where: { group_folder_id: folder_id },
    });
  }

  async getFoldersTree(user_id: number, groupIds?: number[], hw_type?: string, classType?: string): Promise<GroupFolder[]> {
    let trees = await this.folderGroupsRepository.manager.getTreeRepository(GroupFolder).findTrees({});
    if (groupIds && groupIds.length) {
      trees = trees.filter((tree) => groupIds.includes(tree.group_id));
    } else if (user_id) {
      trees = trees.filter((tree) => tree.user_id === user_id && !tree.group_id);
    }

    return this.filterFolderTreeType(this.filterFolderTree(trees), classType, hw_type);
  }

  filterFolderTreeType(folders: GroupFolder[], classType: string, hw_type: string): GroupFolder[] {
    const filteredFolders: GroupFolder[] = [];
    for (const folder of folders) {
      if ((classType && folder.class === classType) || (hw_type && folder.hw_type === hw_type) || (!classType && !hw_type)) {
        const filteredFolder = { ...folder };
        filteredFolders.push(filteredFolder);
        if (folder.children && folder.children.length >= 1) {
          filteredFolder.children = this.filterFolderTreeType(folder.children, classType, hw_type);
        }
      }
    }
    return filteredFolders;
  }

  filterFolderTree(folders: GroupFolder[]): GroupFolder[] {
    for (const folder of folders) {
      folder.user_id = undefined;
      folder.group_id = undefined;
      if (folder.children && folder.children.length >= 1) {
        folder.children = this.filterFolderTree(folder.children);
      }
    }
    return folders;
  }

  async getFoldersPaths(): Promise<Record<string, string>> {
    const folders = await this.folderGroupsRepository.manager.getTreeRepository(GroupFolder).findTrees({
      relations: ["_group"],
      depth: 999
    });

    const pathMap: { [parent_id: string]: string; } = {};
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
    };

    for (const folder of folders) {
      recursiveBuildPath(folder);
    }

    return pathMap;
  }

  async createFolder(folder: CreateGroupFolder, user_id?: number): Promise<GroupFolder> {
    const parentFolder = folder.parent ? await this.getFolder(folder.parent) : null;
    const newFolder = this.folderGroupsRepository.create({
      label: folder.label,
      parent: parentFolder,
      user_id: user_id ? user_id : undefined,
      group_id: folder.group_id ? folder.group_id : parentFolder ? parentFolder.group_id : null,
      hw_type: folder.hw_type ?? parentFolder?.hw_type,
      class: folder.class ?? parentFolder?.class
    });
    return await this.folderGroupsRepository.save(newFolder);
  }

  async updateFolder(folder_id: string, folder: Partial<CreateGroupFolder>, user_id?: number): Promise<GroupFolder> {
    const existingFolder = await this.getFolder(folder_id);
    if (!existingFolder) {
      throw new Error('Folder not found');
    }
    existingFolder.label = folder.label || existingFolder.label;
    return await this.folderGroupsRepository.save(existingFolder);
  }

  async deleteFolder(folder_id: string): Promise<void> {
    const folder = await this.getFolder(folder_id);
    if (!folder) {
      throw new Error('Folder not found');
    }

    const descendants = await this.folderGroupsRepository.manager.getTreeRepository(GroupFolder).findDescendants(folder);
    const folderIds = descendants.map((descendant) => descendant.group_folder_id);

    await this.folderGroupsRepository.manager.transaction(async (manager) => {
      const serverGroups = await manager.getRepository(ServerGroup).find({
        select: { server_group_id: true },
        where: { group_folder_id: In(folderIds) }
      });
      const serverGroupIds = serverGroups.map((serverGroup) => serverGroup.server_group_id);
      if (serverGroupIds.length) {
        await manager.getRepository(ObjectItem).delete({ item_id: In(serverGroupIds) });
        await manager.getRepository(ServerGroup).delete({ server_group_id: In(serverGroupIds) });
      }
      await manager.getRepository(GroupFolder).delete({ group_folder_id: folder_id });
    });
  }

}