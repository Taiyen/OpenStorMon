
import { Body, Controller, Delete, ForbiddenException, Get, HttpStatus, Param, Post, Put, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import { UserModifyGuard } from '@xormon/guard/userModify.guard';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { XormonException } from '@xormon/exception/xormon.exception';
import { Request } from 'express';
import {
  DevicesResponseDTO,
  SGRegexPreviewDTO,
  StorageGroupDTO,
  StorageGroupResponseDTO,
  StorageGroupsResponseDTO,
  GroupsFolderResponseDTO,
  GroupGroupsFolderResponseDTO,
  GroupGroupFolderTree,
  CreateGroupFolder,
  GroupFolderResponseDTO
} from '../../common/storageGroups.dto';
import { ItemRegexWrapper } from '../architecture/ItemRegexWrapper';
import { User } from '../users/User';
import { StorageGroupService } from './storage_group.service';
import { AgentMappingInterceptor } from '@xormon/interceptor/agentMapping.interceptor';
import { MenuAccessInterceptor } from '@xormon/interceptor/menuAccess.interceptor';
import { Audit } from '@xormon/service/configuration/Audit';
import { auditEventId } from '@entity/auditEvent.entity';

@ApiTags('Storage Group')
@ApiBearerAuth()
@Controller('api/storage_group')
export class StorageGroupController {
  constructor(private readonly storageGroupService: StorageGroupService) { }

  @Get('v1/')
  @UseInterceptors(AgentMappingInterceptor, MenuAccessInterceptor)
  async getStorageGroups(@Req() request: Request): Promise<StorageGroupsResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    const storageGroups = await this.storageGroupService.getStorageGroupsWithRelations(user.user_id, user.groups.map(g => g.group_id));
    let sgroups = [];
    let regex = false;

    const storageFolderPaths = await this.storageGroupService.getFoldersPaths();

    for (const storageGroup of storageGroups) {
      let devices = [];
      if (storageGroup.storage_group_devices.length >= 1) {
        devices = storageGroup.storage_group_devices.filter(device => device._item !== null && device._item !== undefined);
      } else if (storageGroup.storage_group_regex.length >= 1) {
        regex = true;
        devices = await ItemRegexWrapper.getItemsByRegex('storage', 'device', storageGroup.storage_group_regex.map((regex) => regex.regex))
      }
      sgroups.push({
        storage_group_id: storageGroup.storage_group_id,
        label: storageGroup.label,
        description: storageGroup.description,
        regex: regex,
        group_folder_id: storageGroup.group_folder_id ? storageGroup.group_folder_id : storageGroup.group_id,
        path: storageFolderPaths[storageGroup.group_folder_id] ? storageFolderPaths[storageGroup.group_folder_id] : storageGroup._group ? "/" + storageGroup._group.name : "/",
        devices: devices.map((device) => {
          if (regex) {
            return {
              label: device.label,
              item_id: device.item_id,
              hw_type: device.hw_type,
            };
          } else {
            return {
              label: device._item.label,
              item_id: device.item_id,
              hw_type: device._item.hw_type,
            };
          }
        }),
        group: storageGroup.group_id
          ? {
            group_id: storageGroup._group.group_id,
            name: storageGroup._group.name
          }
          : null
      });
    }

    return {
      statusCode: HttpStatus.OK,
      data: sgroups,
    };
  }

  @Post('v1/preview')
  async preview(@Body() preview: SGRegexPreviewDTO): Promise<DevicesResponseDTO> {
    const devices = await ItemRegexWrapper.getItemsByRegex('storage', 'device', preview.regex)
    return {
      statusCode: HttpStatus.OK,
      data: devices.map((device) => {
        return {
          item_id: device.item_id,
          hw_type: device.hw_type,
          label: device.label,
        };
      }),
    };
  }

  @Post('v1/')
  @UseGuards(UserModifyGuard)
  async createStorageGroup(@Req() request: Request, @Body() storage_group: StorageGroupDTO): Promise<StorageGroupResponseDTO> {
    const user = await User.getUserByRequest(request);
    const sgroup = await this.storageGroupService.saveStorageGroup(storage_group, user.user_id);
    const storageFolderPaths = await this.storageGroupService.getFoldersPaths();
    if (sgroup.storage_group_id) {
      let devices = [];
      let regex = false;
      if (sgroup.storage_group_devices.length >= 1) {
        devices = sgroup.storage_group_devices;
      } else if (sgroup.storage_group_regex.length >= 1) {
        regex = true;
        devices = await this.storageGroupService.regex(sgroup.storage_group_regex.map((regex) => regex.regex));
      }

      Audit.log(request, auditEventId.GROUPING_ADD, storage_group.label, user.user_id);

      return {
        statusCode: HttpStatus.OK,
        data: {
          storage_group_id: sgroup.storage_group_id,
          label: sgroup.label,
          description: sgroup.description,
          regex: regex,
          path: storageFolderPaths[sgroup.group_folder_id] ? storageFolderPaths[sgroup.group_folder_id] : sgroup._group ? "/" + sgroup._group.name : "/",
          devices: devices.map((device) => {
            if (regex) {
              return {
                label: device.label,
                item_id: device.item_id,
                hw_type: device.hw_type,
              };
            } else {
              return {
                label: device._item.label,
                item_id: device.item_id,
                hw_type: device._item.hw_type,
              };
            }
          }),
          group: sgroup.group_id
            ? {
              group_id: sgroup._group.group_id,
              name: sgroup._group.name
            }
            : null
        },
      };
    } else {
      throw new XormonException('Error occurred while creating the storage group', HttpStatus.BAD_REQUEST);
    }
  }

  @Put('v1/:storage_group_id')
  @UseGuards(UserModifyGuard)
  async updateStorageGroup(
    @Req() request: Request,
    @Param('storage_group_id') storage_group_id: string,
    @Body() storage_group: Partial<StorageGroupDTO>
  ): Promise<StorageGroupResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    if (!(await this.storageGroupService.checkStorageGroupOwner(storage_group_id, user.user_id, user.groups?.map(g => g.group_id) ?? []))) {
      throw new ForbiddenException();
    }
    const storageGroupPaths = await this.storageGroupService.getFoldersPaths();
    const sgroup = await this.storageGroupService.updateStorageGroup(storage_group_id, storage_group, user.user_id, user.groups?.map(g => g.group_id) ?? []);
    if (sgroup.storage_group_id) {
      let devices = [];
      let regex = false;
      if (sgroup.storage_group_devices.length >= 1) {
        devices = sgroup.storage_group_devices;
      } else if (sgroup.storage_group_regex.length >= 1) {
        regex = true;
        devices = await this.storageGroupService.regex(sgroup.storage_group_regex.map((regex) => regex.regex));
      }

      Audit.log(request, auditEventId.GROUPING_EDIT, storage_group.label, user.user_id);

      return {
        statusCode: HttpStatus.OK,
        message: 'storage group updated',
        data: {
          storage_group_id: sgroup.storage_group_id,
          label: sgroup.label,
          description: sgroup.description,
          regex: regex,
          path: storageGroupPaths[sgroup.group_folder_id] ? storageGroupPaths[sgroup.group_folder_id] : sgroup._group ? "/" + sgroup._group.name : "/",
          devices: devices.map((device) => {
            if (regex) {
              return {
                label: device.label,
                item_id: device.item_id,
                hw_type: device.hw_type,
              };
            } else {
              return {
                label: device._item.label,
                item_id: device.item_id,
                hw_type: device._item.hw_type,
              };
            }
          }),
          group: sgroup.group_id
            ? {
              group_id: sgroup._group.group_id,
              name: sgroup._group.name
            }
            : null
        },
      };
    } else {
      throw new XormonException('Error occurred while updating the storage group', HttpStatus.BAD_REQUEST);
    }
  }

  @Delete('v1/:storage_group_id')
  @UseGuards(UserModifyGuard)
  async deleteStorageGroup(@Req() request: Request, @Param('storage_group_id') storage_group_id: string): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    if (!(await this.storageGroupService.checkStorageGroupOwner(storage_group_id, user.user_id, user.groups?.map(g => g.group_id) ?? []))) {
      throw new ForbiddenException();
    }
    const storageGroup = await this.storageGroupService.getStorageGroup(storage_group_id)
    const deleted = await this.storageGroupService.deleteStorageGroup(storage_group_id);
    if (deleted.affected >= 1) {
      Audit.log(request, auditEventId.GROUPING_DELETE, storageGroup.label, user.user_id);
      return {
        statusCode: HttpStatus.OK,
        message: 'storage group deleted',
      };
    } else {
      throw new XormonException('Error occurred while deleting the storage group', HttpStatus.BAD_REQUEST);
    }
  }

  @Get('v1/folders')
  async getStorageGroupFolders(@Req() request): Promise<GroupsFolderResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    const folders = await this.storageGroupService.getFoldersTree(user.user_id, undefined);
    return {
      statusCode: HttpStatus.OK,
      data: folders
    };
  }

  @Get('v1/folders/groups')
  async getGroupFolders(@Req() request): Promise<GroupGroupsFolderResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    const tree: GroupGroupFolderTree[] = [];

    for (const group of user.groups) {
      const groupFolders = await this.storageGroupService.getFoldersTree(undefined, [group.group_id]);
      tree.push({
        group_id: group.group_id,
        label: group.name,
        children: groupFolders
      });
    }
    return {
      statusCode: HttpStatus.OK,
      data: tree
    }
  }

  @Post('v1/folder')
  @UseGuards(UserModifyGuard)
  async createFolder(@Req() request: Request, @Body() folder: CreateGroupFolder): Promise<GroupFolderResponseDTO> {
    const user = await User.getUserByRequest(request);
    const createdFolder = await this.storageGroupService.createFolder(folder, user.user_id);
    if (createdFolder) {
      return {
        statusCode: HttpStatus.CREATED,
        message: 'Folder created',
        data: {
          group_folder_id: createdFolder.group_folder_id,
          label: createdFolder.label,
          group_id: createdFolder.group_id ? createdFolder.group_id : null
        }
      };
    } else {
      throw new XormonException('Error occurred while creating the folder', HttpStatus.BAD_REQUEST);
    }
  }

  @Put('v1/folder/:group_folder_id')
  @UseGuards(UserModifyGuard)
  async updateFolder(
    @Req() request: Request,
    @Param('group_folder_id') group_folder_id: string,
    @Body() folder: Partial<CreateGroupFolder>
  ): Promise<GroupFolderResponseDTO> {
    const user = await User.getUserByRequest(request);
    const updatedFolder = await this.storageGroupService.updateFolder(group_folder_id, folder, user.user_id);
    if (updatedFolder) {
      return {
        statusCode: HttpStatus.OK,
        message: 'Folder updated',
        data: {
          group_folder_id: updatedFolder.group_folder_id,
          label: updatedFolder.label,
        }
      };
    } else {
      throw new XormonException('Error occurred while updating the folder', HttpStatus.BAD_REQUEST);
    }
  }

  @Delete('v1/folder/:group_folder_id')
  @UseGuards(UserModifyGuard)
  async deleteFolder(@Req() request: Request, @Param('group_folder_id') group_folder_id: string): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request);
    const deleted = await this.storageGroupService.deleteFolder(group_folder_id);
    return {
      statusCode: HttpStatus.OK,
      message: 'Folder deleted',
    };
  }
}
