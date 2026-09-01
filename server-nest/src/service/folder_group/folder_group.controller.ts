import { Body, Controller, Delete, ForbiddenException, Get, HttpStatus, Param, Post, Put, Query, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { FolderGroupService } from "./folder_group.service";
import { UserModifyGuard } from '@xormon/guard/userModify.guard';
import { XormonException } from '@xormon/exception/xormon.exception';
import { GroupFolderResponseDTO, CreateGroupFolder, GroupsFolderResponseDTO, GroupGroupsFolderResponseDTO, GroupGroupFolderTree } from '@xormon/common/storageGroups.dto';
import { User } from '../users/User';
import { Request } from 'express';
import { BasicResponseDTO } from "@xormon/common/basicResponse.dto";

@ApiTags('Folder Group')
@ApiBearerAuth()
@Controller('api/folder_group')
export class FolderGroupController {
  constructor(private readonly folderGroupService: FolderGroupService) { }


  @Get('v1/folder/:group_folder_id')
  async getFolder(@Req() request: Request, @Param('group_folder_id') group_folder_id: string): Promise<GroupFolderResponseDTO> {
    const user = await User.getUserByRequest(request);
    const folder = await this.folderGroupService.getFolder(group_folder_id);
    if (folder) {
      return {
        statusCode: HttpStatus.OK,
        message: 'Folder retrieved',
        data: {
          group_folder_id: folder.group_folder_id,
          label: folder.label,
          group_id: folder.group_id ? folder.group_id : null
        }
      };
    } else {
      throw new XormonException('Folder not found', HttpStatus.NOT_FOUND);
    }
  }

  @Get('v1/folders')
  async getFolders(@Req() request: Request, @Query("hw_type") hw_type?: string, @Query("class") classType?: string): Promise<GroupsFolderResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    const folders = await this.folderGroupService.getFoldersTree(user.user_id, undefined, hw_type, classType);
    return {
      statusCode: HttpStatus.OK,
      data: folders
    };
  }

  @Get('v1/folders/groups')
  async getFoldersGroups(@Req() request: Request, @Query("hw_type") hw_type?: string, @Query("class") classType?: string): Promise<GroupGroupsFolderResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    const tree: GroupGroupFolderTree[] = [];

    for (const group of user.groups) {
      const groupFolders = await this.folderGroupService.getFoldersTree(undefined, [group.group_id], hw_type, classType);
      tree.push({
        group_id: group.group_id,
        label: group.name,
        children: groupFolders
      });
    }
    return {
      statusCode: HttpStatus.OK,
      data: tree
    };
  }

  @Post('v1/folder')
  @UseGuards(UserModifyGuard)
  async createFolder(@Req() request: Request, @Body() folder: CreateGroupFolder): Promise<GroupFolderResponseDTO> {
    const user = await User.getUserByRequest(request);
    const createdFolder = await this.folderGroupService.createFolder(folder, user.user_id);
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
    const updatedFolder = await this.folderGroupService.updateFolder(group_folder_id, folder, user.user_id);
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
    const deleted = await this.folderGroupService.deleteFolder(group_folder_id);
    return {
      statusCode: HttpStatus.OK,
      message: 'Folder deleted',
    };
  }
}
