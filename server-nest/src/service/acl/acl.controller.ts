import { Body, Controller, Delete, Get, Headers, HttpStatus, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AclMenuChangesResponseDTO, AclMenuFolder, AclMenuItem, AclMenuLink, AclMenuResponseDTO, AclResponseDTO } from '@xormon/common/aclResponse.dto';
import { BasicResponseDTO } from '@xormon/common/basicResponse.dto';
import { MenuFolder } from '@xormon/common/menuResponse.dto';
import { Architecture } from '@xormon/service/architecture/Architecture';
import { MenuService } from '@xormon/service/menu/menu.service';
import { UsersService } from "@xormon/service/users/users.service";
import { ACLCheck } from './ACLCheck';
import { ACLService } from './acl.service';
import { Request } from 'express';
import { getDataSource } from '@xormon/config/dataSource';
import { fromACL } from '@xormon/common/aclResponse.dto';
import { ACL } from '@xormon/entity/acl.entity';
import { XormonException } from '@xormon/exception/xormon.exception';
import { In } from 'typeorm';
import { ParseBoolPipe } from '@nestjs/common';
import { DefaultValuePipe } from '@nestjs/common';
import { Audit } from "../configuration/Audit";
import { auditEventId } from "../../entity/auditEvent.entity";
import { User } from "../users/User";
import { AdminGuard } from '@xormon/guard/admin.guard';

@ApiTags('ACL')
@ApiBearerAuth()
@Controller('api/acl')
@UseGuards(AdminGuard)
export class ACLController {

  constructor(
    private readonly menuService: MenuService,
    private readonly ACLService: ACLService,
    private readonly usersService: UsersService
  ) {}

  /** return all rules */
  @Get('v1/rules/')
  async getRules(): Promise<AclResponseDTO> {
    const rules = await this.ACLService.getRules();
    return {
      statusCode: HttpStatus.OK,
      data: rules.map((acl) => fromACL(acl))
    };
  }

  /** return rules per group */
  @Get('v1/rules/:group_id')
  async getGroupRules(@Param('group_id') group_id: number): Promise<AclResponseDTO> {
    const rules = await this.ACLService.getRules(group_id);
    return {
      statusCode: HttpStatus.OK,
      data: rules.map((acl) => fromACL(acl))
    };
  }

  /** return filtered rules */
  @Get('v1/rules-filtered')
  async getRulesFiltered(@Query('filter') filter: any): Promise<any> {
    if (typeof filter === 'string') {
      filter = JSON.parse(filter);
    }
    const rules = await getDataSource().getRepository(ACL).find(filter);
    return {
      statusCode: HttpStatus.OK,
      data: rules
    };
  }

  /** create rules */
  @Post('v1/rules/:group_id')
  async createRules(@Req() request: Request, @Headers() headers, @Param('group_id') group_id: number, @Body() AclRule: AclResponseDTO): Promise<AclResponseDTO> {
    const createdRules = await this.ACLService.saveRules(group_id, AclRule);
    if (createdRules) {
      return {
        statusCode: HttpStatus.CREATED,
        message: 'rules created',
        data: createdRules.map((acl) => fromACL(acl))
      };
    } else {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'error during rule creation',
        data: null
      };
    }
  }

  @Post('v1/rules/:group_id/from')
  async copyRules(
    @Req() request: Request,
    @Headers() headers,
    @Param('group_id') group_id: number,
    @Body('groups') groups: number[]
  ): Promise<any> {
    const rules = (await this.getRulesFiltered({
      relations: {
        group: true,
      },
      where: {
        group: {
          group_id: In([ group_id, ...groups ]),
        },
      },
    })).data;
    const newRules = new Set<string>();
    const oldRules = new Set<string>();
    for (const rule of rules) {
      const d = {
        type: rule.type,
        _class: rule._classId,
        hwType: rule.hwTypeId,
        subsystem: rule.subsystemId,
        objectItem: rule.objectItemId,
      };
      const ser = JSON.stringify(d);
      ((rule.group.group_id == group_id) ? oldRules : newRules).add(ser);
    }
    const rulesToAdd = [...newRules].filter((r) => !oldRules.has(r)).map((x) => JSON.parse(x));

    return await this.createRules(
      request,
      headers,
      group_id,
      { data: rulesToAdd }
    );
  }

  /** delete all rules */
  @Delete('v1/rules/')
  async clearRules(@Req() request: Request, @Headers() headers): Promise<BasicResponseDTO> {
    await this.ACLService.clearRules();

    return {
      statusCode: HttpStatus.OK,
      message: 'request to clear rules accepted'
    };
  }

  /** delete rules */
  @Delete('v1/rules/:group_id')
  async deleteRules(@Req() request: Request, @Headers() headers, @Param('group_id') group_id: number, @Query('strict') strict: boolean = false): Promise<BasicResponseDTO> {
    await this.ACLService.deleteRules(group_id);

    if (!strict) {
      await this.ACLService.createAdminRolesRules(group_id);
    }

    return {
      statusCode: HttpStatus.OK,
      message: 'request to delete rules accepted'
    };
  }

  /** Save */
  @Put('v1/tree/:group_id')
  async updateRules(@Req() request: Request, @Headers() headers, @Param('group_id') group_id: number, @Body() AclTree: AclMenuResponseDTO): Promise<BasicResponseDTO> {
    const update = await this.ACLService.updateRules(group_id, AclTree);
    if (update) {
      return {
        statusCode: HttpStatus.OK,
        message: 'rules updated'
      };
    } else {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'error during rule update',
        error: 'Rules not updated'
      };
    }
  }

  /** Save (only) changes */
  @Put('v1/tree/changes/:group_id')
  async updateRulesChanges(@Req() request: Request, @Headers() headers, @Param('group_id') group_id: number, @Body() changes: AclMenuChangesResponseDTO): Promise<BasicResponseDTO> {
    const update = await this.ACLService.updateRuleChanges(group_id, changes);
    if (update) {
      const user = await User.getUserByRequest(request);
      const group = await this.usersService.getGroup(group_id);
      Audit.log(request, auditEventId.ACL_SETTINGS_EDIT, group.name, user.user_id);
      return {
        statusCode: HttpStatus.OK,
        message: 'rules updated'
      };
    } else {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'error during rule update',
        error: 'Rules not updated'
      };
    }
  }

  /**
   * Returns menu-like tree for class and hw_type
   * @returns menu tree per hw_type
   */
  // @Get('v1/tree')
  async getRoot(@Query('group_id') group_id: number, assignAcl: boolean = true): Promise<AclMenuResponseDTO> {
    let menuItems = [];

    let classes = await Architecture.getClasses();
    for (let technology_class of classes) {
      const classStatus = assignAcl
          ? await ACLCheck.getClassStatus([group_id], technology_class.class, false)
          : null;
      let classFolder = new AclMenuFolder(technology_class.label, '', classStatus, technology_class.class);
      classFolder.url = '';
      let classChildrenItems = [];
      if (technology_class.class === 'san' || technology_class.class === 'storage' || technology_class.class === 'lan') {
        let items = [];
        if (technology_class.class === 'san') {
          items = await this.menuService.getSanRoot(null);
        }
        else if (technology_class.class === 'lan') {
          items = await this.menuService.getLanRoot(null);
        }
        else {
          const devices = await this.menuService.getDevices('storage');
          for (const device of devices) {
            let path = device.hw_type.toLowerCase() + '/device?ids=' + device.item_id;
            items.push(new MenuFolder(device.label, path, device.hw_type.toLowerCase(), 'device', device.item_id));
          }
        }
        items = await this.ACLService.filterFolder(items);
        items = await this.ACLService.convertItemPaths(items);
        if (assignAcl) {
          items = await this.ACLService.assignStatusDeviceFolder(items, group_id, technology_class.class);
        }
        classChildrenItems = items;
      } else {
        let items = await this.menuService.getRoot(technology_class.class);
        for (const item of items) {
          if (await this.menuService.checkItem(item.hw_type)) {
            let hwType = item.hw_type.toLowerCase();
            let hwTypeStatus = assignAcl
                ? await ACLCheck.getHwTypeStatus([group_id], hwType, false)
                : null;
            let hwTypeFolder = (technology_class.class !== 'cloud')
              ? new AclMenuFolder(item.label, hwType, hwTypeStatus, undefined, hwType)
              : new AclMenuLink(item.label, '', hwTypeStatus);
            classChildrenItems.push(hwTypeFolder);
          }
        }
      }
      classFolder.children = classChildrenItems;
      menuItems.push(classFolder);
    }

    return {
      statusCode: HttpStatus.OK,
      data: menuItems,
    };
  }

  /**
   * Returns menu-like tree for class and hw_type for entire depth
   * @returns menu tree per hw_type for entire depth
   */
  @Get('v1/tree')
  @UseGuards(AdminGuard)
  async getTree(
    @Query('group_id') group_id: number[],
    @Query('statuses', new DefaultValuePipe(false), ParseBoolPipe) statuses: boolean,
    @Query('refresh', new DefaultValuePipe(false), ParseBoolPipe) refresh: boolean
  ): Promise<AclMenuResponseDTO> {
    const aclData = await this.ACLService.getACLTree(group_id, statuses, true, refresh);

    return {
      statusCode: HttpStatus.OK,
      data: aclData.tree,
      statuses: statuses ? aclData.statuses : undefined,
    };
  }

  /**
   * Returns menu tree of hw_type
   * @returns menu tree of hw_type
   */
  @Get('v1/tree/hw_type/:hw_type')
  async getHwType(
    @Param('hw_type') hw_type: string,
    @Query('group_id') group_id: number,
    assignAcl: boolean = true
  ): Promise<AclMenuResponseDTO> {
    let menuItems = [];
    const hwTypeClass = await this.ACLService.getHwTypeClass(hw_type);
    if (hwTypeClass === 'virtualization' && hw_type === 'power') {
      menuItems = await this.ACLService.getVirtualizationSubsys(hw_type);
    }
    else if (hwTypeClass === 'virtualization' && hw_type === 'mainframe') {
      menuItems = await this.ACLService.getVirtualizationSubsys(hw_type);
    }
    else {
      menuItems = await this.menuService.getHwTypeItems(hw_type, true);
    }

    menuItems = await this.ACLService.filterFolder(menuItems);
    menuItems = await this.ACLService.convertItemPaths(menuItems);
    if (assignAcl) {
      menuItems = await this.ACLService.assignStatus(menuItems, group_id);
      menuItems = await this.ACLService.assignStatusSubsysFolder(menuItems, group_id, hw_type);
    }

    return {
      statusCode: HttpStatus.OK,
      data: menuItems,
    };
  }

  /**
   * Returns items in folder
   * @param hw_type hw_type of page
   * @param subsystem subsystem || folder type
   * @param item_ids parents ids || id
   * @returns menu items & folders
   */
  @Get('v1/tree/hw_type/:hw_type/:subsystem')
  async getSubsystem(
    @Param('hw_type') hw_type: string,
    @Param('subsystem') subsystem: string,
    @Query('group_id') group_id: number,
    @Query('ids') item_ids?: string,
    assignAcl: boolean = true
  ): Promise<AclMenuResponseDTO> {
    let menuItems = [];
    const hwTypeClass = await this.ACLService.getHwTypeClass(hw_type);
    if (hwTypeClass === 'virtualization' && hw_type === 'power') {
      menuItems = await this.ACLService.getVirtualizationSubsysItems(hw_type, subsystem);
    }
    else if (hwTypeClass === 'virtualization' && hw_type === 'mainframe') {
      menuItems = await this.ACLService.getVirtualizationSubsysItems(hw_type, subsystem);
    }
    else if (hwTypeClass === 'storage' && subsystem === 'device') {
      menuItems = await this.ACLService.getStorageDeviceSubsysItems(hw_type, item_ids);
    }
    else if (hwTypeClass === 'san' && subsystem === 'sanport') {
      menuItems = await this.menuService.getSubsystemItems(hw_type, 'sanport-items', item_ids, true);
    }
    else {
      menuItems = await this.menuService.getSubsystemItems(hw_type, subsystem, item_ids, true);
    }

    menuItems.forEach((mi) => {
      if (Array.isArray(mi.itemId)) {
        if (mi.itemId.length !== 1) {
          throw new XormonException(`Multiple itemIds (${mi.itemId})!`, 500, "Internal server error");
        }
        mi.itemId = mi.itemId[0];
      }
    });
    menuItems = await this.ACLService.filterFolder(menuItems);
    menuItems = await this.ACLService.convertItemPaths(menuItems);
    if (assignAcl) {
      menuItems = await this.ACLService.assignStatus(menuItems, group_id);
      if ((hwTypeClass.includes('san') || hwTypeClass.includes('lan')) && subsystem === 'fabric') {
        menuItems = await this.ACLService.assignStatusDeviceFolder(menuItems, group_id, hwTypeClass);
      } else {
        menuItems = await this.ACLService.assignStatusSubsysFolder(menuItems, group_id, hw_type, subsystem, item_ids);
      }
    }

    return {
      statusCode: HttpStatus.OK,
      data: menuItems,
    };
  }


}
