import { Body, Controller, Delete, ForbiddenException, Get, HttpStatus, Param, Post, Put, Query, Req, UseGuards } from "@nestjs/common";
import { UserModifyGuard } from '@xormon/guard/userModify.guard';
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { ServerGroupService } from "./serverGroup.service";
import { ItemsResponseDTO, ServerGroupDTO, ServerGroupResponseDTO, ServerGroupsResponseDTO } from "@dto/serverGroup.dto";
import { User } from "../users/User";
import { Request } from "express";
import { XormonException } from "@xormon/exception/xormon.exception";
import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { PM } from "../configuration/PM";
import { Audit } from '@xormon/service/configuration/Audit';
import { auditEventId } from '@entity/auditEvent.entity';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';

@ApiTags('ServerGroups')
@ApiBearerAuth()
@Controller('api/server_groups')
export class ServerGroupController {
    constructor(
        private readonly serverGroupService: ServerGroupService,
    ) { }

    @Get('v1/')
    async getServerGroups(@Req() request: Request, @Query('hw_types') hw_types?: string, @Query('class') _class?: string): Promise<ServerGroupsResponseDTO> {
        const user = await User.getUserByRequest(request, true);
        const groupIds = user.groups?.map(g => g.group_id);
        let hwTypes = hw_types.split(",");
        const serverGroups = await this.serverGroupService.getServerGroups(user.user_id, hwTypes, _class, groupIds);
        const groupFolderPaths = await this.serverGroupService.getFoldersPaths();
        const retData = [];
        for (const sg of serverGroups) {
            retData.push({
                server_group_id: sg.server_group_id,
                description: sg.description,
                label: sg.label,
                items: await ACLCheck.filter(groupIds, sg.server_group_items.map((sgi) => sgi._item).filter(i => i)),
                hw_type: sg.hw_type,
                class: sg.class,
                group_folder_id: sg.group_folder_id || sg.group_id + "",
                group_id: sg.group_id,
                path: groupFolderPaths[sg.group_folder_id] ? groupFolderPaths[sg.group_folder_id] : sg._group ? "/" + sg._group.name : "/",
            });
        }
        return {
            statusCode: HttpStatus.OK,
            data: retData.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))
        };
    }

    @Get('v1/items')
    async getValidItems(@Query('hw_type') hw_type?: string, @Query('class') _class?: string): Promise<ItemsResponseDTO> {
        const items = await this.serverGroupService.getValidItems(hw_type, _class);
        return {
            statusCode: HttpStatus.OK,
            data: items
        };
    }

    @Post('v1/')
    @UseGuards(UserModifyGuard)
    async createServerGroup(@Req() request: Request, @Body() server_group: ServerGroupDTO): Promise<ServerGroupResponseDTO> {
        const user = await User.getUserByRequest(request);
        const wsToken = User.getWsTokenByRequest(request);
        server_group.user_id = user.user_id;
        if (server_group.items.length < 1) {
            throw new XormonException("Trying to create group with 0 items", HttpStatus.BAD_REQUEST);
        }

        const sgroup = await this.serverGroupService.saveServerGroup(server_group);
        if (sgroup) {

            const sgWithDevices = await this.serverGroupService.getServerGroupWithRelation(sgroup.server_group_id);

            if (sgWithDevices.server_group_items.length > 0) {
                PM.sendMessage('backend', {
                    action: "refresh-menu",
                    userId: user.user_id,
                    excludeWsToken: wsToken,
                });
                Audit.log(request, auditEventId.GROUPING_ADD, server_group.label, user.user_id);
                return {
                    statusCode: HttpStatus.OK,
                    data: {
                        server_group_id: sgWithDevices.server_group_id,
                        description: sgWithDevices.description,
                        label: sgWithDevices.label,
                        items: sgWithDevices.server_group_items.map((sgi) => sgi._item),
                        group_folder_id: sgWithDevices.group_folder_id,
                        group_id: sgWithDevices.group_id,
                    }
                };


            } else {
                throw new XormonException("Created group with 0 items", HttpStatus.BAD_REQUEST);
            }

        } else {
            throw new XormonException("Failed at creating  group", HttpStatus.INTERNAL_SERVER_ERROR);
        }

    }

    @Put('v1/:server_group_id')
    @UseGuards(UserModifyGuard)
    async updateServerGroup(@Req() request: Request, @Param("server_group_id") server_group_id: string, @Body() server_group: ServerGroupDTO): Promise<ServerGroupResponseDTO> {
        const user = await User.getUserByRequest(request, true);
        const wsToken = User.getWsTokenByRequest(request);

        if (await this.serverGroupService.checkOwnership(server_group_id, user.user_id, user.groups?.map(g => g.group_id))) {

            const updated = await this.serverGroupService.updateServerGroup(server_group_id, server_group, user.user_id, user.groups?.map(g => g.group_id) ?? []);

            if (updated) {
                PM.sendMessage('backend', {
                    action: "refresh-menu",
                    userId: user.user_id,
                    excludeWsToken: wsToken,
                });
                Audit.log(request, auditEventId.GROUPING_EDIT, server_group.label, user.user_id);
                return {
                    statusCode: HttpStatus.OK,
                    data: {
                        server_group_id: updated.server_group_id,
                        label: updated.label,
                        description: updated.description,
                        items: updated.server_group_items.map(i => i._item),
                        group_folder_id: updated.group_folder_id
                    }
                };

            } else {
                throw new XormonException("Failed while updating group", HttpStatus.BAD_REQUEST);
            }

        } else {
            throw new ForbiddenException();
        }

    }

    @Delete('v1/:server_group_id')
    @UseGuards(UserModifyGuard)
    async deleteServerGroup(@Req() request: Request, @Param("server_group_id") server_group_id: string): Promise<BasicResponseDTO> {
        const user = await User.getUserByRequest(request, true);
        const wsToken = User.getWsTokenByRequest(request);

        if (await this.serverGroupService.checkOwnership(server_group_id, user.user_id, user.groups?.map(g => g.group_id))) {
            const serverGroup = await this.serverGroupService.getServerGroupById(server_group_id);
            const deleted = await this.serverGroupService.deleteServerGroup(server_group_id);

            if (deleted && deleted.affected) {
                PM.sendMessage('backend', {
                    action: "refresh-menu",
                    userId: user.user_id,
                    excludeWsToken: wsToken,
                });
                Audit.log(request, auditEventId.GROUPING_DELETE, serverGroup ? serverGroup.label : "Undefined Server Group", user.user_id);
                return {
                    statusCode: HttpStatus.OK,
                    message: "Successfuly deleted linux group"
                };
            } else {
                throw new XormonException("Failed at deleting group", HttpStatus.BAD_REQUEST);
            }

        } else {
            throw new ForbiddenException();
        }

    }

}