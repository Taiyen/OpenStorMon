import { Body, Controller, Delete, ForbiddenException, Get, HttpStatus, InternalServerErrorException, NotFoundException, Param, Post, Query, Req, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { MenuClassFolder, MenuFolder, MenuItem, MenuLink, MenuResponseDTO } from '@dto/menuResponse.dto';
import { CustomTopRequest, CustomTopResponseDTO, OverviewRequest, OverviewResponseDTO, EstimatorRequest, EstimatorResponseDTO, PageResponseDTO, TabResponseDTO, TopologyRequest, TableRowsResponseDTO, TableContentRequest, Page, StateTimelineBox, StateTimelineResponseDTO, TableBoxResponseDTO, SummaryResponseDTO, PerformanceFilterRequestDTO, PerformanceFilterResponseDTO, PerformanceFilterResponseWrapperDTO, PerformanceFacet, PerformanceFacetValue, GraphTableProperty, TrendsResponseDTO } from '@dto/pageResponse.dto';
import { Architecture } from '@xormon/service/architecture/Architecture';
import { StorageGroupService } from '@xormon/service/storage_group/storage_group.service';
import { MenuService } from './menu.service';
import { storageGlobalPages } from './menu/Stor';

import { getDataSource } from '@xormon/config/dataSource';
import { In } from 'typeorm';
import { ObjectItem } from '@entity/objectItem.entity';
import { AgentMappingInterceptor } from '@xormon/interceptor/agentMapping.interceptor';
import { NetflowInterceptor } from '@xormon/interceptor/netflow.interceptor';
import { MenuAccessInterceptor } from '@xormon/interceptor/menuAccess.interceptor';
import { Request } from 'express';
import { User } from '../users/User';
import { MenuHandler } from './MenuHandler';
import { CustomTop } from './menu/CustomTop';
import { Overview } from './menu/Overview';
import { Estimator } from './menu/Estimator';
import { Trends } from './menu/Trends';
import { Topology } from './menu/Topology';
import { ServerGroupService } from '../server_group/serverGroup.service';
import { GroupGroupFolder, GroupGroupsResponseDTO } from '@dto/storageGroups.dto';
import { PerformanceTable, LazyContentRequest } from './menu/PerformanceTable';
import { ItemGroupWrapper } from '../custom_group/ItemGroupWrapper';
import { MenuFavoriteResponseDTO, MenuFavorites, MenuFavoritesDTO, MenuFavoritesResponseDTO } from '@dto/menuFavorites.dto';
import { Cmdb } from "./menu/Cmdb";
import { ServerGroup } from "../../entity/serverGroup.entity";
import { HealthStatusTimelineBuilder } from "./menu/HealthStatusTimelineBuilder";
import { markGroupLinks, withGroupId } from './menu/groupLinks';
import { Status, StatusType } from "../../entity/healthStatus.entity";
import { PerformanceBuilder } from "../metrics/PerformanceBuilder";
import { ExporterValuesEnum } from "@const/exporter.constants";
import { PERFORMANCE_NAME_FILTER_KEY } from "@const/pageResponse.constants";
import { Summary } from "./menu/Summary";
import { ACLCheck } from "../acl/ACLCheck";
import { ITEM_STATUS } from '@const/aclResponse.constants';

@ApiTags('Menu')
@ApiBearerAuth()
@Controller('api/menu')
export class MenuController {
  constructor(private readonly menuService: MenuService, private readonly storageGroupService: StorageGroupService, private readonly serverGroupService: ServerGroupService) { }

  /**
  * Returns menu page
  * @param hw_type hw_type of page
  * @param type type of page
  * @param item_id item_id of page
  * @returns menu page
  */
  @Get('v1/page/:hw_type/:type')
  // NetflowInterceptor first = outermost, appends its tab after the agent tabs are merged
  @UseInterceptors(NetflowInterceptor, AgentMappingInterceptor, MenuAccessInterceptor)
  async getPage(
    @Req() request: Request,
    @Param('hw_type') hw_type: string,
    @Param('type') type: string,
    @Query('item_id') item_id?: string,
    @Query('group_id') group_id?: string
  ): Promise<PageResponseDTO> {
    item_id = item_id ? item_id.replaceAll(" ", "+") : undefined;

    const menuHandler = new MenuHandler(hw_type, request);
    //menuHandler.setDebug();
    let page;
    try {
      page = await menuHandler.getPage(type, item_id ? item_id : undefined, group_id ? group_id : undefined);
    } catch (e) {
      console.error(e);
      throw new InternalServerErrorException('Failed to get menu page: ' + e.message);
    }
    return {
      statusCode: HttpStatus.OK,
      data: page,
    };
  }

  /**
  * Returns menu page with custom date range (for StateTimeline date picker refresh)
  * @param hw_type hw_type of page
  * @param type type of page
  * @param item_id item_id of page
  * @param body start and end timestamps (in seconds) and optional timezone (IANA format)
  * @returns menu page with data in specified date range
  */
  @Post('v1/page/:hw_type/:type')
  @UseInterceptors(AgentMappingInterceptor, MenuAccessInterceptor)
  async getPageWithDateRange(
    @Req() request: Request,
    @Param('hw_type') hw_type: string,
    @Param('type') type: string,
    @Query('item_id') item_id?: string,
    @Query('group_id') group_id?: string,
    @Body() body?: { start?: number; end?: number; timezone?: string; }
  ): Promise<PageResponseDTO> {
    item_id = item_id ? item_id.replaceAll(" ", "+") : undefined;

    const menuHandler = new MenuHandler(hw_type, request);
    //menuHandler.setDebug();
    let page;
    try {
      page = await menuHandler.getPage(type, item_id ? item_id : undefined, group_id ? group_id : undefined, body);
    } catch (e) {
      console.error(e);
      throw new InternalServerErrorException('Failed to get menu page: ' + e.message);
    }
    return {
      statusCode: HttpStatus.OK,
      data: page,
    };
  }

  /**
  * lazy load tab content
  * @param hw_type hw_type of page
  * @param type type of page
  * @param tab tab of page
  * @param item_id item_id of page
  * @returns menu page
  */
  @Get('v1/page/:hw_type/:type/:tab')
  @UseInterceptors(AgentMappingInterceptor, MenuAccessInterceptor)
  async getTab(
    @Req() request: Request,
    @Param('hw_type') hw_type: string,
    @Param('type') type: string,
    @Param('tab') tab: string,
    @Query('item_id') item_id?: string
  ): Promise<TabResponseDTO> {

    const menuHandler = new MenuHandler(hw_type, request);
    //menuHandler.setDebug();

    let content = await menuHandler.getTab(type, item_id ? item_id : undefined, tab);

    return {
      statusCode: HttpStatus.OK,
      data: content,
    };
  }

  /**
   * Returns menu tree of storages per hw_type
   * @returns menu tree of storages per hw_type
   */
  @Get('v1/folder')
  @UseInterceptors(AgentMappingInterceptor, MenuAccessInterceptor)
  async getRoot(@Req() request: Request, @Query('class') technology_class?: string): Promise<MenuResponseDTO> {
    //async getRoot(): Promise<MenuResponseDTO> {
    try {
      let classes = await Architecture.getClasses();
      let class_flag = false;
      if (technology_class) {
        classes = [{ class: technology_class, label: technology_class }];
        class_flag = true;
      }

      const processClass = async (_class: { class: string; label: string; }) => {
        let classChildrenItems = [];

        if (_class.class === 'san') {
          classChildrenItems = await this.menuService.getSanRoot(request);
        } else if (_class.class === 'lan') {
          classChildrenItems = await this.menuService.getLanRoot(request);
        } else if (_class.class === 'tape') {
          classChildrenItems = await this.menuService.getTapeRoot(request);
        } else {
          const items = await this.menuService.getRoot(_class.class);
          const filtered = items.filter(item => item.hw_type !== 'as400');
          const checks = await Promise.all(filtered.map(item => this.menuService.checkItem(item.hw_type)));

          for (let i = 0; i < filtered.length; i++) {
            if (checks[i]) {
              const item = filtered[i];
              // temporary solution
              if (item.label === 'OS Agent') item.label = 'Linux';
              classChildrenItems.push(new MenuFolder(item.label, item.hw_type.toLowerCase(), item.hw_type.toLowerCase()));
            }
          }
          classChildrenItems.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }));
        }

        return { _class, classChildrenItems };
      };

      if (class_flag) {
        const { classChildrenItems } = await processClass(classes[0]);
        return {
          statusCode: HttpStatus.OK,
          data: classChildrenItems,
        };
      }

      const results = await Promise.all(classes.map(processClass));
      const menuItems = results.map(({ _class, classChildrenItems }) => {
        const classFolder = new MenuClassFolder(_class.label, _class.class, false, null);
        if (classChildrenItems?.filter(item => !item.isGroupedGroupFolder).length > 0) {
          classFolder.isActive = true;
          classFolder.children = classChildrenItems;
        }
        return classFolder;
      });

      return {
        statusCode: HttpStatus.OK,
        data: menuItems,
      };
    } catch (e) {
      throw new InternalServerErrorException('Failed to get root menu: ' + e.message);
    }
  }

  /**
   * Returns menu tree of hw_type
   * @returns menu tree of hw_type
   */
  @Get('v1/folder/hw_type/:hw_type')
  @UseInterceptors(AgentMappingInterceptor, MenuAccessInterceptor)
  async getHwType(
    @Req() request: Request,
    @Param('hw_type') hw_type: string
  ): Promise<MenuResponseDTO> {
    //let menuItems = await this.menuService.getHwTypeItems(hw_type);

    let menuHandler = new MenuHandler(hw_type, request);
    let menuItems = await menuHandler.getRootFolder();

    return {
      statusCode: HttpStatus.OK,
      data: menuItems,
    };
  }

  /**
   * Returns menu tree of storage groups
   * @returns menu tree of storage groups
   */
  @Get('v1/folder/sgroups')
  async getStorageGroups(@Req() request: Request): Promise<MenuResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    let storageGroups = await this.storageGroupService.getStorageGroups(user.user_id);
    storageGroups.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    const multilevelGroups = [];
    const rootLevelGroups = [];
    for (const group of storageGroups) {
      if (group.group_folder_id) {
        multilevelGroups.push(group);
      } else {
        rootLevelGroups.push(group);
      }
    }
    //let menuItems: MenuItem[] = storageGlobalPages('sgroup');
    let menuItems: MenuItem[] = this.storageGroupService.fillFolderTreeWithGroups(await this.storageGroupService.buildStorageGroupsTree(null, user.user_id), multilevelGroups);
    for (const storageGroup of rootLevelGroups) {
      menuItems.push({
        title: storageGroup.label,
        url: '/api/menu/v1/folder/sgroup/' + storageGroup.storage_group_id,
        itemId: storageGroup.storage_group_id,
        isStorageGroup: true
      });
    }

    for (const menuItem of menuItems) {
      menuItem.isPersonalGroupOrFolder = true;
    }

    return {
      statusCode: HttpStatus.OK,
      data: menuItems,
    };
  }

  /**
   * Returns menu tree of group storage groups
   * @returns menu tree of group storage groups
   */
  @Get('v1/folder/group_sgroups')
  async getGroupStorageGroups(@Req() request: Request): Promise<GroupGroupsResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    let groupFolders: GroupGroupFolder[] = [];
    const userGroups = user.groups.map(g => g.group_id);
    let storageGroups = await this.storageGroupService.getGroupStorageGroups(userGroups);

    const multilevelGroups = [];
    const rootLevelGroups = [];
    for (const group of storageGroups) {
      if (group.group_folder_id) {
        multilevelGroups.push(group);
      } else {
        rootLevelGroups.push(group);
      }
    }

    const rootGroupFolders = await this.storageGroupService.getGroupRootGRoupFolders(userGroups);
    const rootGroupFolderMap: Record<string, number> = {};

    for (const folder of rootGroupFolders) {
      rootGroupFolderMap[folder.group_folder_id] = folder.group_id;
    }

    let menuItems: MenuItem[] = this.storageGroupService.fillFolderTreeWithGroups(await this.storageGroupService.buildStorageGroupsTree(userGroups, undefined, false), multilevelGroups, false);

    for (const group of user.groups) {
      groupFolders.push({
        group_id: group.group_id,
        title: group.name,
        children: menuItems.filter(sgf => rootGroupFolderMap[sgf.itemId] === group.group_id).concat(rootLevelGroups.filter(storageGroup => storageGroup.group_id === group.group_id && !storageGroup.group_folder_id).map(storageGroup => {
          return {
            title: storageGroup.label,
            url: '/api/menu/v1/folder/sgroup/' + storageGroup.storage_group_id,
            itemId: storageGroup.storage_group_id,
            isStorageGroup: true,
            isGroupFolder: true,
            isGroupedGroupFolder: true,
            isPersonalGroupOrFolder: false
          };
        })),
        isGroupedGroupFolder: true
      });
    }

    return {
      statusCode: HttpStatus.OK,
      data: groupFolders,
    };
  }

  /**
   * Returns menu tree of storage group
   * @returns menu tree of storage group
   */
  @Get('v1/folder/sgroup/:storage_group_id')
  @UseInterceptors(AgentMappingInterceptor, MenuAccessInterceptor)
  async getStorageGroup(@Req() request: Request, @Param('storage_group_id') storage_group_id: string): Promise<MenuResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    let storageGroup = await this.storageGroupService.getStorageGroup(storage_group_id);
    const folder = await this.storageGroupService.getFolder(storage_group_id);
    if (!storageGroup && folder) {
      return {
        statusCode: HttpStatus.OK,
        data: [],
      };
    }

    if (storageGroup.user_id !== user.user_id && !(user.groups.map(g => g.group_id).includes(storageGroup.group_id))) {
      throw new ForbiddenException();
    }

    let menuItems: MenuItem[] = [];

    // sgroup total
    menuItems.push(new MenuLink('Totals', 'sgroup/total?item_id=' + storageGroup.storage_group_id, 'sgroup'));
    menuItems.push(new MenuLink('Capacity', 'sgroup/capacity?item_id=' + storageGroup.storage_group_id, 'capacity'));

    storageGroup.storage_group_devices = storageGroup.storage_group_devices.filter(d => d._item);
    storageGroup.storage_group_devices.sort((a, b) => a._item.label.localeCompare(b._item.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (const device of storageGroup.storage_group_devices) {
      menuItems.push({
        title: device._item.label,
        url:
          //'/api/menu/v1/folder/class/storage/' + device._item.hw_type.toLowerCase() + '/' + device._item.subsystem.toLowerCase() + '?ids=' + device.item_id,
          '/api/menu/v1/folder/hw_type/' + device._item.hw_type.toLowerCase() + '/' + device._item.subsystem.toLowerCase() + '?ids=' + device.item_id,
        hwType: device._item.hw_type.toLowerCase(),
        subsystem: device._item.subsystem.toLowerCase(),
        itemId: device.item_id,
      });
    }

    return {
      statusCode: HttpStatus.OK,
      data: menuItems,
    };
  }

  @Get('v1/folder/servergroups')
  async getServerGroups(@Req() request: Request): Promise<MenuResponseDTO> {
    const user = await User.getUserByRequest(request);

    let serverGroups = await this.serverGroupService.getServerGroups(user.user_id);
    serverGroups.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    //let menuItems: MenuItem[] = storageGlobalPages('sgroup');
    let menuItems: MenuItem[] = [];
    for (const serverGroup of serverGroups) {
      menuItems.push({
        title: serverGroup.label,
        url: '/api/menu/v1/folder/servergroup/' + serverGroup.server_group_id,
        itemId: serverGroup.server_group_id,
      });
    }

    return {
      statusCode: HttpStatus.OK,
      data: menuItems,
    };
  }

  /**
   * Returns menu tree of storages
   * @returns menu tree of storages
   */
  @Get('v1/folder/class/storage')
  @UseInterceptors(AgentMappingInterceptor, MenuAccessInterceptor)
  async getStorages(@Req() request: Request): Promise<MenuResponseDTO> {
    let devices = await this.menuService.getDevices('storage');
    let menuItems: MenuItem[] = storageGlobalPages('storage');

    // // ACL filter
    // if (request) {
    //   const user = await User.getUserByRequest(request, true);
    //   const ids = await ACLCheck.filterItems(user.groups.map(group => group.group_id), devices.map(device => device.item_id));

    //   devices = devices.filter(device => ids.includes(device.item_id));
    // }

    devices.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    for (const device of devices) {
      let path = device.hw_type.toLowerCase() + '/device?ids=' + device.item_id;
      menuItems.push(new MenuFolder(device.label, path, device.hw_type.toLowerCase(), 'device', device.item_id));
    }

    return {
      statusCode: HttpStatus.OK,
      data: menuItems,
    };
  }

  /**
   * Returns items in folder
   * @param hw_type hw_type of page
   * @param subsystemOrFolderType subsystem || folder type
   * @param item_ids parents ids || id
   * @returns menu items & folders
   */
  @Get('v1/folder/hw_type/:hw_type/:subsystemOrFolderType')
  @UseInterceptors(AgentMappingInterceptor, MenuAccessInterceptor)
  async getSubsystem(
    @Req() request: Request,
    @Param('hw_type') hw_type: string,
    @Param('subsystemOrFolderType') subsystemOrFolderType: string,
    @Query('ids') itemIds?: string,
    @Query('group_id') group_id?: string,
  ): Promise<MenuResponseDTO> {

    //let menuItems = await this.menuService.getSubsystemItems(hw_type, subsystemOrFolderType, itemIds, undefined, request);

    const menuHandler = new MenuHandler(hw_type, request);
    //menuHandler.setDebug();

    // "group" is the server-group folder for most devices, but a few have a
    // subsystem of their own by that name (oracledb; cloudian, where a group is
    // the tenant owning the buckets) and must reach their own menu handler.
    if (subsystemOrFolderType === "group" && !["oracledb", "cloudian"].includes(hw_type)) {
      if (!itemIds) {
        return {
          statusCode: HttpStatus.OK,
          data: [],
        };
      } else {
        const group = await getDataSource().getRepository(ServerGroup).findOneBy({ server_group_id: itemIds });
        if (!group) {
          return {
            statusCode: HttpStatus.OK,
            data: [],
          };
        }
      }
    }

    let menuItems = await menuHandler.getFolder(subsystemOrFolderType, itemIds, undefined, group_id);
    if (group_id) markGroupLinks(menuItems, group_id);

    return {
      statusCode: HttpStatus.OK,
      data: menuItems
    };
  }

  /**
   * Returns menu path to item
   * @param hw_type hw_type of page or 'sgroup'
   * @param type page type
   * @param item_id item_id
   * @returns menu path to item
   */
  @Get('v1/getpath/:hw_type/:type')
  @UseInterceptors(AgentMappingInterceptor, MenuAccessInterceptor)
  async getPath(
    @Req() request: Request,
    @Param('hw_type') hw_type: string,
    @Param('type') type: string,
    @Query('item_id') item_id?: string,
    @Query('sgroup_id') sgroup_id?: string,
    @Query('group_id') group_id?: string,
  ): Promise<MenuResponseDTO> {
    let menuItems = [];
    item_id = item_id ? item_id.replaceAll(" ", "+") : undefined;

    if (hw_type === 'sgroup' || sgroup_id) {
      if (!sgroup_id && item_id) {
        sgroup_id = item_id;
        item_id = undefined;
      }

      const getPath = async (sgroup_id: string, item_id: string, storageGroups: MenuItem[], folderParents: string[]): Promise<MenuItem[]> => {
        let menuItems: MenuItem[] = [];

        for (const storageGroup of storageGroups) {
          const sgId = storageGroup.itemId || storageGroup.group_id + "";
          if (storageGroup.itemId == sgroup_id) {
            storageGroup.children = (await this.getStorageGroup(request, storageGroup.itemId)).data;

            if (item_id) {
              const item = await getDataSource().getRepository(ObjectItem).findOneBy({ item_id: item_id });

              if (item) {
                const menuHandler = new MenuHandler(item.hw_type, request);
                const path = await menuHandler.getPath(type, item_id);

                const deviceId = path.find(item => item?.subsystem === 'device')?.itemId;

                for (const sgItem of storageGroup.children) {
                  if (sgItem?.subsystem === 'device' && sgItem.itemId === deviceId) {
                    sgItem.children = path && path[0] ? path[0].children : [];
                  }
                }
              }
            }
          } else if (folderParents && folderParents.includes(sgId)) {
            storageGroup.children = await getPath(sgroup_id, item_id, storageGroup.children, folderParents);
          }
          menuItems.push(storageGroup);
        }

        return menuItems;
      };

      const storageGroup = await this.storageGroupService.getStorageGroup(sgroup_id);
      if (storageGroup && storageGroup.group_id) {

        const groupStorageGroups = await this.getGroupStorageGroups(request);

        const foldersPath = await this.storageGroupService.getStorageGroupMpath(storageGroup.group_folder_id);
        const parents = foldersPath ? foldersPath.split(".").filter(p => p) : [];
        if (storageGroup.group_id) {
          parents.push(storageGroup.group_id + "");
        }
        menuItems = await getPath(sgroup_id, item_id, groupStorageGroups.data, parents);

      } else {
        const storageGroups = await this.getStorageGroups(request);
        const foldersPath = await this.storageGroupService.getStorageGroupMpath(storageGroup.group_folder_id);
        const parents = foldersPath ? foldersPath.split(".").filter(p => p) : [];
        menuItems = await getPath(sgroup_id, item_id, storageGroups.data, parents);
      }

    } else {

      const menuHandler = new MenuHandler(hw_type, request);
      //menuHandler.setDebug();

      try {
        menuItems = await menuHandler.getPath(type, item_id, group_id);
        menuItems = this.fixGroupIdsInPath(menuItems);
      } catch (e) {
        if (e instanceof NotFoundException) {
          throw e;
        } else {
          throw new InternalServerErrorException('Failed to get menu path: ' + e.message);
        }
      }
      //menuItems =
      //  item_id !== undefined ? await this.menuService.getPath(hw_type, type, item_id) : await this.menuService.getPath(hw_type, type);
    }

    return {
      statusCode: HttpStatus.OK,
      data: menuItems,
    };
  }

  /**
   *
   * Returns menu path to item
   * @param sgroup_id sgroup_id
   * @param hw_type hw_type of page
   * @param type page type
   * @param item_id item_id
   * @returns menu path to item
   */
  /**
   * Walk the path tree and correct &group_id= on every node.
   * The group node itself (subsystem='group', isGroupFolder=false) defines the correct
   * group_id for its subtree. Items outside any group node have group_id removed.
   */
  private fixGroupIdsInPath(items: MenuItem[], currentGroupId?: string): MenuItem[] {
    for (const item of items) {
      let childGroupId = currentGroupId;

      // Actual server-group node (not a folder container) — defines context for children
      if (item.subsystem === 'group' && !item.isGroupFolder && item.itemId != null) {
        childGroupId = String(item.itemId);
      }

      // Fix group_id in the url field; a grouped copy of a page must not share the direct copy's url
      if (item.url?.includes('group_id=')) {
        item.url = this.applyGroupIdToStr(item.url, currentGroupId);
      } else if (currentGroupId) {
        item.url = withGroupId(item.url, currentGroupId);
      }

      // Fix group_id in itemId (some implementations append it there)
      const idStr = item.itemId != null ? String(item.itemId) : null;
      if (idStr?.includes('&group_id=')) {
        item.itemId = currentGroupId
          ? idStr.split('&group_id=')[0] + '&group_id=' + currentGroupId
          : idStr.split('&group_id=')[0];
      }

      if (item.children?.length) {
        item.children = this.fixGroupIdsInPath(item.children, childGroupId);
      }
    }
    return items;
  }

  private applyGroupIdToStr(str: string, groupId?: string): string {
    if (groupId) {
      return str.replace(/([?&])group_id=[^&#]*/g, `$1group_id=${groupId}`);
    }
    return str
      .replace(/&group_id=[^&#]*/g, '')
      .replace(/\?group_id=[^&#]*&/, '?')
      .replace(/\?group_id=[^&#]*$/, '');
  }

  @Get('v1/getpath/sgroup/:hw_type/:type')
  async getPathSgroup(
    @Req() request: Request,
    @Param('hw_type') hw_type: string,
    @Param('type') type: string,
    @Query('item_id') item_id?: string,
    @Query('sgroup_id') sgroup_id?: string
  ): Promise<MenuResponseDTO> {
    let menuItems = [];
    item_id = item_id ? item_id.replaceAll(" ", "+") : undefined;
    const menuHandler = new MenuHandler(hw_type, request);
    const path = await menuHandler.getPath(type, item_id);

    //const path = await this.menuService.getPath(hw_type, type, item_id);
    const deviceId = path.find(item => item?.subsystem === 'device')?.itemId;

    const getPath = async (sgroupId: string, storageGroups: MenuItem[]): Promise<MenuItem[]> => {
      let menuItems: MenuItem[] = [];

      for (const menuItem of storageGroups) {
        if (menuItem.itemId === sgroupId) {
          menuItem.children = (await this.getStorageGroup(request, menuItem.itemId)).data;

          for (const sgChild of menuItem.children) {
            if (sgChild?.subsystem === 'device' && sgChild.itemId === deviceId) {
              sgChild.children = path && path[0] ? path[0].children : [];
            }
          }

        }
        menuItems.push(menuItem);
      }
      return menuItems;
    };

    const storageGroup = await this.storageGroupService.getStorageGroup(sgroup_id);

    if (!storageGroup) {
      throw new NotFoundException();
    }

    if (storageGroup && storageGroup.group_id) {
      const groupStorageGroups = await this.getGroupStorageGroups(request);
      for (const groupStorageGroup of groupStorageGroups.data) {
        if (groupStorageGroup.group_id === storageGroup.group_id) {
          groupStorageGroup.children = await getPath(sgroup_id, groupStorageGroup.children);
        }
        menuItems.push(groupStorageGroup);
      }
    } else {
      const storageGroups = await this.getStorageGroups(request);
      menuItems = await getPath(sgroup_id, storageGroups.data);
    }

    return {
      statusCode: HttpStatus.OK,
      data: menuItems,
    };
  }

  @Get('v1/search/:class')
  async leftMenuSearch(
    @Req() request: Request,
    @Param('class') _class: string,
    @Query('hw_type') hw_type?: string,
    @Query('searchText') searchText?: string
  ) {

    //return await this.menuTreeTask.makeTreeChanges();
    let items = await this.menuService.searchItems(request, _class, hw_type, searchText);
    return {
      statusCode: HttpStatus.OK,
      data: items,
    };
  }

  @Post('v1/overview')
  async getOverviewData(@Body() request: OverviewRequest, @Req() req: Request): Promise<OverviewResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await Overview.getPage(request, req),
    };
  }

  @Get('v1/summary/:item_id')
  async getSummary(@Req() req: Request, @Param('item_id') itemId: string): Promise<SummaryResponseDTO> {
    // Item check
    const item = await getDataSource().getRepository(ObjectItem).findOneBy({ item_id: itemId });
    if (!item) {
      throw new NotFoundException("Item not found");
    }

    // ACL check
    const user = await User.getUserByRequest(req, true);
    if (await ACLCheck.getItemStatus(user.groups.map(g => g.group_id), itemId, false) === ITEM_STATUS.denied) {
      throw new ForbiddenException("Access denied");
    }

    let summary = await (new Summary(itemId, req)).gen();
    if (!summary) {
      summary = await Summary.genWithoutDefinition(itemId, req);
    }

    return {
      statusCode: HttpStatus.OK,
      data: summary,
    };
  }

  @Post('v1/estimator')
  async getEstimatorData(@Body() request: EstimatorRequest, @Req() req: Request): Promise<EstimatorResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await Estimator.getPage(request, req),
    };
  }

  @Get('v1/trends')
  async getTrendsData(@Req() req: Request): Promise<TrendsResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await Trends.getPage(req),
    };
  }

  @Get('v1/trends/:hwType')
  async getTrendsDataForHwType(@Req() req: Request, @Param('hwType') hwType: string): Promise<TrendsResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await Trends.getPage(req, hwType === 'overview' ? undefined : hwType),
    };
  }

  @Get('v1/trends/:hwType/tab/:tab')
  async getTrendsTab(@Req() req: Request, @Param('hwType') hwType: string, @Param('tab') tab: string): Promise<TabResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await Trends.getTab(req, hwType === 'overview' ? undefined : hwType, tab),
    };
  }

  @UseInterceptors(MenuAccessInterceptor)
  @Get('v1/tools/trends')
  async getTrendsTree(@Req() request: Request): Promise<MenuResponseDTO> {
    let menuItems = [];
    try {
      const { data: root } = await this.getRoot(request);
      menuItems = Trends.getTrendsMenuTree(root);
    } catch (e) {
      throw new InternalServerErrorException('Failed to get trends menu: ' + e.message);
    }

    return {
      statusCode: HttpStatus.OK,
      data: menuItems,
    };
  }

  @Post('v1/table')
  async getTableRows(@Req() req: Request, @Body() request: {}): Promise<TableRowsResponseDTO> {
    let rows = [];

    if (request['type']) {
      switch (request['type']) {
        case 'performance-table':
          rows = await PerformanceTable.getLazyContent(request as LazyContentRequest);
          break;
        default:
          break;
      }
    }

    return {
      statusCode: HttpStatus.OK,
      data: rows,
    };
  }

  @Post('v1/top')
  async getCustomTopData(@Req() req: Request, @Body() request: CustomTopRequest): Promise<CustomTopResponseDTO> {

    let itemIds;

    if (request.itemGroup) {
      const items = (await ItemGroupWrapper.getItemsByData(
        request.itemGroup,
        request.subsystem,
        request.hw_type)
      );
      itemIds = items?.map(item => item.item_id) ?? [];
    }

    const customTop = new CustomTop(request.hw_type, request.subsystem,
      request.metrics,
      request.start, request.end,
      request.type,
      request.parentsSubsystem ? request.parentsSubsystem : undefined,
      req,
      itemIds,
      true
    );

    return {
      statusCode: HttpStatus.OK,
      data: {
        title: request.pageLabel ? request.pageLabel : "TOP",
        content: [
          await customTop.genTable()
        ]
      },
    };
  }

  /**
   * Server-side filtering/faceting for PerformanceBox: narrows the candidate
   * item set by sidebar (selectedFilters) and table header (columnFilters)
   * criteria, and returns per-label facet counts, without ever shipping the
   * full item/property universe to the browser.
   */
  @Post('v1/performance-filter/:hw_type/:type')
  async getPerformanceFilterData(
    @Req() request: Request,
    @Param('hw_type') hw_type: string,
    @Param('type') type: string,
    @Body() body: PerformanceFilterRequestDTO
  ): Promise<PerformanceFilterResponseWrapperDTO> {
    const menuHandler = new MenuHandler(hw_type, request);

    const ingredients = await menuHandler.getPerformanceIngredients(
      type,
      body.item_id,
      body.group_id,
      body.tab
    );
    const { properties, filterProperties } = ingredients;

    // MenuAccessInterceptor does not guard this route (item_id arrives in the body), so enforce
    // the ACL here regardless of what the page's buildBoxIngredients() already filtered.
    const itemIds = await ACLCheck.filterItemsWithRequest(request, ingredients.itemIds);
    if (ingredients.itemIds.length > 0 && itemIds.length === 0) {
      throw new ForbiddenException('Access denied');
    }

    const selectedFilters = body.selectedFilters ?? {};
    const columnFilters = body.columnFilters ?? {};

    // labels considered by facets/filtering: sidebar filterProperties + any property/column labels referenced by columnFilters
    const propertyLabels = new Set<string>([...(filterProperties ?? []), ...properties.map(p => p.label)]);

    const propertyByLabel = new Map<string, GraphTableProperty>(properties.map(p => [p.label, p]));

    // The Name column is a synthetic display column (item.metadata.name / ObjectItem.label),
    // not a GraphTableProperty or metric — resolve it separately so filtering by name actually
    // narrows `uuids` instead of silently matching everything (see matchesSearch/matchesSelected below).
    const nameByItemId = new Map<string, string>();
    if (itemIds.length) {
      const objectItemsRepository = getDataSource().getRepository(ObjectItem);
      const objectItems = await objectItemsRepository.find({ where: { item_id: In(itemIds) } });
      for (const item of objectItems) {
        nameByItemId.set(item.item_id, item.label ?? item.item_id);
      }
    }

    // metric-column labels: any columnFilters key that isn't a known property label or the synthetic name key
    const metricLabels = Object.keys(columnFilters).filter(label => !propertyByLabel.has(label) && label !== PERFORMANCE_NAME_FILTER_KEY);

    // fetch metric averages (best-effort: label is treated as the metric key) for the metric columns being filtered on
    const metricValuesByLabel = new Map<string, Record<string, string>>();
    for (const metricLabel of metricLabels) {
      try {
        const builder = new PerformanceBuilder([metricLabel], itemIds);
        await builder.init();
        await builder.getAggregates(body.start, body.end, [ExporterValuesEnum.avg]);
        const avgMax = builder.getAvgMaxPerMetric() as Record<string, Record<string, { avg: number; max: number }>>;
        const values: Record<string, string> = {};
        for (const itemId of Object.keys(avgMax)) {
          const metricValue = avgMax[itemId]?.[metricLabel];
          if (metricValue && metricValue.avg !== null && metricValue.avg !== undefined) {
            values[itemId] = String(metricValue.avg);
          }
        }
        // Only record the label as a known metric if it actually resolved to
        // some values — an empty result usually means `metricLabel` isn't a
        // real metric key (e.g. it's the unfiltered Name/Parent column), and
        // treating it as "known but valueless" would make matchesSearch
        // reject every item instead of leaving that column unfiltered.
        if (Object.keys(values).length > 0) {
          metricValuesByLabel.set(metricLabel, values);
        }
      } catch (e) {
        console.error(`[PerformanceFilter] failed to fetch metric values for column '${metricLabel}':`, e);
      }
    }

    // Sidebar checkboxes (selectedFilters) are exact-match, multi-value OR sets.
    // Table header filters (columnFilters) are free-text search boxes (see
    // Grid.tsx handleSearch/XmFilterDropDown): a single case-insensitive
    // substring term, not a discrete value list — must match that semantics or
    // every real search term fails to match and empties the result set.
    const matchesSelected = (itemId: string, label: string, selected: string[]): boolean => {
      if (!selected || selected.length === 0) {
        return true;
      }
      if (label === PERFORMANCE_NAME_FILTER_KEY) {
        const itemValue = nameByItemId.get(itemId);
        return itemValue !== undefined && selected.includes(itemValue);
      }
      const property = propertyByLabel.get(label);
      if (property) {
        const itemValue = property.values?.[itemId]?.value;
        return itemValue !== undefined && itemValue !== null && selected.includes(String(itemValue));
      }
      const metricValues = metricValuesByLabel.get(label);
      if (metricValues) {
        const itemValue = metricValues[itemId];
        return itemValue !== undefined && selected.includes(itemValue);
      }
      if (filterProperties?.includes(label)) {
        const itemValue = nameByItemId.get(itemId);
        return itemValue !== undefined && selected.includes(itemValue);
      }
      // unknown label: don't filter out
      return true;
    };

    const matchesSearch = (itemId: string, label: string, terms: string[]): boolean => {
      const term = terms?.[0];
      if (!term) {
        return true;
      }
      if (label === PERFORMANCE_NAME_FILTER_KEY) {
        const itemValue = nameByItemId.get(itemId);
        return itemValue !== undefined && itemValue.toLowerCase().includes(term.toLowerCase());
      }
      const property = propertyByLabel.get(label);
      if (!property && !metricValuesByLabel.has(label)) {
        if (filterProperties?.includes(label)) {
          const itemValue = nameByItemId.get(itemId);
          return itemValue !== undefined && itemValue.toLowerCase().includes(term.toLowerCase());
        }
        return true;
      }
      const itemValue = property
        ? property.values?.[itemId]?.value
        : metricValuesByLabel.get(label)?.[itemId];
      if (itemValue === undefined || itemValue === null) {
        return false;
      }
      return String(itemValue).toLowerCase().includes(term.toLowerCase());
    };

    const matchesLabel = (itemId: string, label: string, selected: string[], isColumnFilter: boolean): boolean =>
      isColumnFilter ? matchesSearch(itemId, label, selected) : matchesSelected(itemId, label, selected);

    // narrow itemIds by all active filters (sidebar + column)
    const isColumnLabel = (label: string): boolean => label in columnFilters && !(label in selectedFilters);
    const activeFilters: Record<string, string[]> = { ...selectedFilters, ...columnFilters };
    let uuids = itemIds.filter(itemId =>
      Object.keys(activeFilters).every(label => matchesLabel(itemId, label, activeFilters[label], isColumnLabel(label)))
    );

    // compute facets only for sidebar-filterable properties — table header filters
    // are free-text search boxes with no discrete value list to report back.
    const facets: PerformanceFacet[] = [];
    for (const label of propertyLabels) {
      const otherFilters = Object.keys(activeFilters).filter(l => l !== label);
      const candidateIds = itemIds.filter(itemId =>
        otherFilters.every(otherLabel => matchesLabel(itemId, otherLabel, activeFilters[otherLabel], isColumnLabel(otherLabel)))
      );

      const counts = new Map<string, number>();
      const property = propertyByLabel.get(label);
      const metricValues = metricValuesByLabel.get(label);
      for (const itemId of candidateIds) {
        let value: string | undefined;
        if (property) {
          const v = property.values?.[itemId]?.value;
          value = v !== undefined && v !== null ? String(v) : undefined;
        } else if (metricValues) {
          value = metricValues[itemId];
        } else {
          value = nameByItemId.get(itemId);
        }
        if (value === undefined) {
          continue;
        }
        counts.set(value, (counts.get(value) ?? 0) + 1);
      }

      const values: PerformanceFacetValue[] = Array.from(counts.entries()).map(([value, count]) => ({ value, count }));
      facets.push({ label, values });
    }

    const totalMatched = uuids.length;
    if (body.top !== undefined && body.top !== null) {
      uuids = uuids.slice(0, body.top);
    }

    return {
      statusCode: HttpStatus.OK,
      data: {
        facets,
        uuids,
        totalMatched,
      },
    };
  }

  @Post('v1/topology')
  async getTopologyData(@Req() request: Request, @Body() topologyRequest: TopologyRequest): Promise<OverviewResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await Topology.getPage(topologyRequest, request),
    };
  }

  @Post('v1/topology/table')
  async getTopologyTable(@Req() request: Request, @Body() topologyRequest: TopologyRequest): Promise<TableBoxResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await Topology.getTable(topologyRequest, request),
    };
  }


  @Post('v1/favorites/summary')
  async addFavoritesSummary(@Req() request: Request, @Body() body: MenuFavoritesDTO): Promise<MenuFavoriteResponseDTO | void> {

    const user = await User.getUserByRequest(request, true);
    if (!user) {
      throw new ForbiddenException('User not found');
    }

    const id = new URL("https://dummyurl.com" + body.url).searchParams.get("item_id");
    const item = await this.menuService.getItemById(id);
    if (item) {
      body.label = `${item.alias ? item.alias : item.label} (${body.label})`;
    }

    if (body.delete) {
      await this.menuService.deleteMenuFavorites({ ...body, user_id: user.user_id });
    } else {
      if (!body.url || !body.label) {
        throw new ForbiddenException('URL and label are required');
      }
      const result = await this.menuService.saveMenuFavorites({ ...body, user_id: user.user_id });
      return {
        statusCode: HttpStatus.OK,
        data: result
      };
    }

    return {
      statusCode: HttpStatus.OK,
      data: null
    };
  }

  @Get('v1/favorites/summary')
  async getFavoriteSummaries(@Req() request: Request): Promise<MenuFavoritesResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    try {
      const favorites = await this.menuService.getMenuFavorites(user.user_id);
      return {
        statusCode: HttpStatus.OK,
        data: favorites.sort((a, b) => a.label.localeCompare(b.label)),
      };
    } catch (error) {
      console.error('Error getting menu favorites', error);
      throw new InternalServerErrorException('Getting menu favorites failed');
    }
  }

  @Get('v1/cmdb')
  async getCmdbData(@Req() request: Request, @Query("class") _class: string, @Query("hw_type") hw_type: string): Promise<OverviewResponseDTO> {

    let finalClass = _class;
    if (!finalClass) {
      finalClass = await this.menuService.getClassByHwType(hw_type);
    }

    return {
      statusCode: HttpStatus.OK,
      data: new Page(hw_type, await Cmdb.getTabs(request, finalClass, hw_type)),
    };
  }

  @Get('v1/cmdb/tab/:tab')
  async getCmdbTab(@Req() request: Request, @Param('tab') tab: string, @Query("class") _class: string, @Query("hw_type") hw_type: string): Promise<OverviewResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await Cmdb.getTab(request, _class, hw_type, tab),
    };
  }

  @UseInterceptors(MenuAccessInterceptor)
  @Get('v1/tools/topology')
  async getTopologyTree(@Req() request: Request): Promise<MenuResponseDTO> {
    let menuItems = [];
    try {
      const { data: root } = await this.getRoot(request);
      menuItems = await Topology.getTopologyMenuTree(root, request);
    } catch (e) {
      throw new InternalServerErrorException('Failed to get topology menu: ' + e.message);
    }

    return {
      statusCode: HttpStatus.OK,
      data: menuItems,
    };
  }

  @Post('v1/healthstatus/timeline')
  async getHealthStatusTimeline(@Req() request: Request, @Body() body: { itemIds: string[], types: StatusType[], start?: number, end?: number; includeParentInName?: string; includeSubsystemInName?: boolean; noURL?: boolean; }): Promise<StateTimelineResponseDTO> {
    const builder = new HealthStatusTimelineBuilder()
      .setItemIds(body.itemIds)
      .setTypes(body.types)
      .setFillEmptySpans(true, Status.OK)
      .setStartEnd(body.start ? body.start * 1000 : 0, body.end ? body.end * 1000 : Date.now())
      .setApiUrl(request.url)
      .setTimezone(request.headers['x-timezone'] as string)
      .setLazy(false);

    if (body.includeParentInName) {
      builder.setIncludeParentInName(body.includeParentInName);
    }
    if (body.includeSubsystemInName) {
      builder.setIncludeSubsystemInName(body.includeSubsystemInName);
    }
    if (body.noURL) {
      builder.setNoURL(body.noURL);
    }

    const timeline = await builder.build();
    return {
      statusCode: HttpStatus.OK,
      data: timeline
    };
  }
}
