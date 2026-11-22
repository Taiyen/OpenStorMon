import { Body, Controller, Delete, ForbiddenException, Get, HttpCode, HttpException, HttpStatus, NotFoundException, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { UserModifyGuard } from '@xormon/guard/userModify.guard';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { DASHBOARD_TYPE, DEFAULT_DASHBOARD_NOT_FOUND_MSG, HEATMAP_FOLDER_ITEM_ID } from '@const/dashboard.constants';
import { HEALTH_STATUS_ITEM_ID, HEATMAP_ITEM_ID, STATUS } from '@const/healthStatus.constants';
import { MENU_STYLE_CLASS } from '@const/menuResponse.constants';
import { BOX_TYPE, TABLE_STYLE_CLASS } from '@const/pageResponse.constants';
import {
  CreateDTO,
  CreateDashboardItemDTO,
  CreateGrafanaGraphDTO,
  CreateGrafanaTableDTO,
  CreateResponseDTO,
  DashboardDTO,
  DashboardGraph,
  DashboardGroup,
  DashboardGroupsDTO,
  DefaultDashboardDTO,
  FindDashboardItemDTO,
  FindGrafanaItemsDTO,
  GrafanaTreeDTO,
  GroupDashboardFolder,
  GroupDashboardFoldersDTO,
  UpdateDashboardDTO,
  UpdateDashboardFolderDTO,
  UpdateDashboardItemDTO,
  UpdateDashboardGroupDTO,
  DashboardTable,
  DashboardTableDataRequest,
  DashboardTableData,
  FindItemsDTO,
  FindItem,
  GrafanaTreeItem,
  FindGrafanaItem,
  CreateDashboardCustomGraphDTO,
  DashboardCustomGraphsResponseDTO,
  DashboardCustomGraphResponseDTO,
  DashboardCustomGraphPreviewDTO,
  DashboardTreeItemResponseDTO,
  ApplyTemplateDTO,
  CreateDashboardAlertDTO,
  DashboardItemResponseDTO,
  DashboardItemType,
} from '@dto/dashboard.dto';
import { MenuItem, MenuResponseDTO } from '@dto/menuResponse.dto';
import { CapacityTableBox, DashboardBox, FourGraphBox, Page, PageResponseDTO, Tab, TableBox } from '@dto/pageResponse.dto';
import { License } from '@xormon/config/License';
import { DashboardFolder } from '@entity/dashboardFolder.entity';
import { ArchitectureService } from '@xormon/service/architecture/architecture.service';
import { MenuService } from '@xormon/service/menu/menu.service';
import { Request } from 'express';
import { Architecture } from '../architecture/Architecture';
import { CustomGroupWrapper } from '../custom_group/CustomGroupWrapper';
import { HealthStatus } from '../menu/menu/HealthStatus';
import { User } from '../users/User';
import { DashboardService } from './dashboard.service';
import { MenuHandler } from '../menu/MenuHandler';
import { CrossHeatmap } from '../menu/menu/Heatmap';
import { StorTotalPage } from '../menu/menu/Stor';
import { getDataSource } from '@xormon/config/dataSource';
import { StorageGroup } from '@entity/storageGroup.entity';
import { ClassKey } from '@const/class.constants';
import { CustomGroupService } from '../custom_group/custom_group.service';
import { Grafana } from './Grafana';
import { XormonException } from '@xormon/exception/xormon.exception';
import { ApiLicenseException } from '@xormon/exception/apiLicense.exception';
import { DashboardWrapper } from './DashboardWrapper';
import { GrafanaItem } from '@entity/grafanaItem.entity';
import { In, IsNull, Not } from 'typeorm';
import { User as UserEntity } from '@entity/user.entity';
import { AuditEvent, auditEventId } from '@entity/auditEvent.entity';
import { Audit } from '@xormon/service/configuration/Audit';
import { AlertingGroup } from "../../entity/alertingGroup.entity";
import { ITableColumn, Table } from "../menu/menu/Table";
import { DashboardItem } from "../../entity/dashboardItem.entity";
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { ALERT_LEVEL } from "../../common/constants/alerting.constants";
import { Settings } from "../configuration/Settings";

@ApiTags('Dashboard')
@ApiBearerAuth()
@Controller('api/dashboard')
export class DashboardController {
  constructor(
    private readonly dashboardService: DashboardService,
    private readonly menuService: MenuService,
    private readonly architectureService: ArchitectureService,
    private readonly customGroupService: CustomGroupService,
  ) { }

  @Get('v1/default')
  async getDefault(@Req() request: Request): Promise<DefaultDashboardDTO> {
    const user = await User.getUserByRequest(request);
    const dashboard = await this.dashboardService.getDashboardDefault(user.user_id);
    if (dashboard) {
      return {
        statusCode: HttpStatus.OK,
        data: {
          dashboard: await this.getDashboard(request, dashboard.dashboard_id),
          path: (await this.getPath(request, dashboard.dashboard_id)).data
        }
      };
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.NOT_FOUND,
          message: DEFAULT_DASHBOARD_NOT_FOUND_MSG,
          error: 'not found',
        },
        HttpStatus.NOT_FOUND
      );
    }
  }

  @Get('v1/dashboard')
  async getDashboards(@Req() request: Request, @Query('parent') parent?: string): Promise<DashboardDTO[]> {
    let dashboardDTO: DashboardDTO[] = [];
    const user = await User.getUserByRequest(request);
    const dashboards = parent ? await this.dashboardService.getDashboards(parent, user.user_id) : await this.dashboardService.getAllDashboards(user.user_id);
    for (const dashboard of dashboards) {
      dashboardDTO.push(await this.getDashboard(request, dashboard.dashboard_id));
    }
    return dashboardDTO;
  }

  @Get('v1/dashboard/default')
  async getDashboardDefault(@Req() request: Request): Promise<DashboardDTO> {
    const user = await User.getUserByRequest(request);
    const dashboard = await this.dashboardService.getDashboardDefault(user.user_id);
    if (dashboard) {
      return this.getDashboard(request, dashboard.dashboard_id);
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.NOT_FOUND,
          message: DEFAULT_DASHBOARD_NOT_FOUND_MSG,
          error: 'not found',
        },
        HttpStatus.NOT_FOUND
      );
    }
  }

  @Get('v1/health-status')
  async getGlobalStatus(@Req() request: Request): Promise<PageResponseDTO> {
    const statusPage = await new HealthStatus().setAcl(request).getGlobalStatusPage();

    if (statusPage) {
      return {
        statusCode: HttpStatus.OK,
        data: statusPage,
      };
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'Global status page not found',
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  @Get('v1/heatmap')
  async getGlobalHeatmap(@Req() request: Request): Promise<PageResponseDTO> {
    const globalHeatmap = await new CrossHeatmap(request).gen();

    if (globalHeatmap) {
      return {
        statusCode: HttpStatus.OK,
        data: globalHeatmap,
      };
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'Global heatmap page not found',
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  @Get('v1/dashboard/:dashboard_id')
  async getDashboard(@Req() request: Request, @Param('dashboard_id') dashboard_id?: string): Promise<DashboardDTO> {
    const user = await User.getUserByRequest(request, true);

    if (!await this.dashboardService.checkDashboardOwner(dashboard_id, user.user_id, user.groups.map(g => g.group_id))) {
      throw new ForbiddenException();
    }

    const dashboard = await this.dashboardService.getDashboardWithGroups(dashboard_id);
    const folder = dashboard.parent ? await this.dashboardService.getPath(dashboard.parent) : '/';

    let dashboardDTO: DashboardDTO = {
      dashboard_id: dashboard.dashboard_id,
      label: dashboard.label,
      type: dashboard.type,
      groups: [],
      folder: folder,
      default: user.dashboard_id === dashboard.dashboard_id,
      width: dashboard.width
    };

    for (const group of dashboard.dashboard_groups) {
      dashboardDTO.groups.push({
        dashboard_group_id: group.dashboard_group_id,
        label: group.label,
      });
    }

    return dashboardDTO;
  }

  @Put('v1/dashboard/:dashboard_id/default')
  async setDefault(@Req() request: Request, @Param('dashboard_id') dashboard_id: string): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (!await this.dashboardService.checkDashboardOwner(dashboard_id, user.user_id, user.groups.map(g => g.group_id))) {
      throw new ForbiddenException();
    }

    const success = await this.dashboardService.setDefault(dashboard_id, user.user_id);
    const dashboard = await this.dashboardService.getDashboard(dashboard_id);
    Audit.log(request, auditEventId.DASHBOARD_DEFAULT_SET, dashboard.label, user.user_id);

    if (success) {
      return {
        statusCode: HttpStatus.OK,
        message: 'default has been set',
      };
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'the default cannot be set',
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  @Delete('v1/dashboard/:dashboard_id')
  async deleteDashboard(@Req() request: Request, @Param('dashboard_id') dashboard_id: string): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (user.readonly
      && !(await this.dashboardService.checkDashboardOwner(dashboard_id, user.user_id))) {
      throw new ForbiddenException();
    }

    if (!await this.dashboardService.checkDashboardOwner(dashboard_id, user.user_id, user.groups.map(g => g.group_id))) {
      throw new ForbiddenException();
    }

    // in case someone changes their mind about this condition
    //
    // const dashboard = await this.dashboardService.getDashboard(dashboard_id);
    // if (dashboard.default === true) {
    //   throw new HttpException(
    //     {
    //       statusCode: HttpStatus.BAD_REQUEST,
    //       message: 'the default dashboard cannot be deleted',
    //       error: 'bad request',
    //     },
    //     HttpStatus.BAD_REQUEST
    //   );
    // }

    const dashboard = await this.dashboardService.getDashboard(dashboard_id);

    if (await this.dashboardService.deleteDashboard(dashboard_id)) {
      Audit.log(request, auditEventId.DASHBOARD_DELETE, dashboard.label, user.user_id);
      Grafana.check(true, user.user_id).then((activated) => {
        if (activated) {
          Grafana.delete(dashboard_id).catch(e => {
            console.error('Failed to delete dashboard from Grafana', e);
          });
        }
      });

      // send refresh message to UI
      this.dashboardService.refreshDashboardMenu(request, [dashboard.group_id]).catch(e => {
        console.error("[DashboardMessageEvent] Failed to send message", e);
      });

      return {
        statusCode: HttpStatus.OK,
        message: 'Dashboard deleted',
      };
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'dashboard was not deleted',
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  @Post('v1/folder')
  async saveFolder(@Req() request: Request, @Body() folder: CreateDTO): Promise<CreateResponseDTO> {
    const user = await User.getUserByRequest(request);

    if (user.readonly && ((folder.group_id ?? null) !== null)) {
      throw new ForbiddenException();
    }

    const saved = await this.dashboardService.saveDashboardFolder({
      ...folder,
      type: DASHBOARD_TYPE.global,
    }, user.user_id);
    if (saved) {
      Audit.log(request, auditEventId.DASHBOARD_FOLDER_ADD, folder.label, user.user_id);
      Grafana.check(true, user.user_id).then((activated) => {
        if (activated) {
          Grafana.syncFolder('create', saved, folder.parent).catch(e => {
            console.error('Failed to sync dashboard folder to Grafana', e);
          });
        }
      });

      // send refresh message to UI
      this.dashboardService.refreshDashboardMenu(request, [folder.group_id]).catch(e => {
        console.error("[DashboardMessageEvent] Failed to send message", e);
      });

      return {
        statusCode: HttpStatus.CREATED,
        message: 'Dashboard folder successfully saved',
        data: {
          label: saved.label,
          parent: saved.parent ? saved.parent.dashboard_folder_id : null,
          id: saved.dashboard_folder_id,
        },
      };
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'dashboard folder was not saved',
          error: 'bad request',
          data: null,
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  @Delete('v1/folder/:dashboard_folder_id')
  async deleteDashboardFolder(@Req() request: Request, @Param('dashboard_folder_id') dashboard_folder_id: string): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (user.readonly
      && !(await this.dashboardService.checkDashboardFolderOwner(dashboard_folder_id, user.user_id))) {
      throw new ForbiddenException();
    }

    if (!await this.dashboardService.checkDashboardFolderOwner(dashboard_folder_id, user.user_id, user.groups.map(g => g.group_id))) {
      throw new ForbiddenException();
    }

    const folder = await this.dashboardService.getFolder(dashboard_folder_id);

    if (await this.dashboardService.deleteDashboardFolder(dashboard_folder_id)) {
      Audit.log(request, auditEventId.DASHBOARD_FOLDER_DELETE, folder.label, user.user_id);
      Grafana.check(true, user.user_id).then((activated) => {
        if (activated) {
          Grafana.deleteFolder(dashboard_folder_id).catch(e => {
            console.error('Failed to sync dashboard folder to Grafana', e);
          });
        }
      });

      // send refresh message to UI
      this.dashboardService.refreshDashboardMenu(request, [folder.group_id]).catch(e => {
        console.error("[DashboardMessageEvent] Failed to send message", e);
      });

      return {
        statusCode: HttpStatus.OK,
        message: 'Dashboard folder deleted',
      };
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'dashboard folder was not deleted (does it include a default dashboard?)',
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  @Put('v1/folder/:dashboard_folder_id')
  async updateDashboardFolder(
    @Req() request: Request,
    @Body() folder: UpdateDashboardFolderDTO,
    @Param('dashboard_folder_id') dashboard_folder_id: string
  ): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (user.readonly
      && (!await this.dashboardService.checkDashboardFolderOwner(dashboard_folder_id, user.user_id)
        || ((folder.group_id ?? null) !== null))) {
      throw new ForbiddenException();
    }

    if (!await this.dashboardService.checkDashboardFolderOwner(dashboard_folder_id, user.user_id, user.groups.map(g => g.group_id))) {
      throw new ForbiddenException();
    }

    const beforeUpdate = await this.dashboardService.getFolder(dashboard_folder_id);
    let groupsToRefresh = beforeUpdate.group_id ? [beforeUpdate.group_id] : [];
    if (folder.group_id && folder.group_id !== beforeUpdate.group_id) {
      groupsToRefresh.push(folder.group_id);
      const childrenFolders = await this.dashboardService.getChildrenFolders(beforeUpdate);
      const dashboards = await this.dashboardService.getDashboardsByFolderIds(
        [...childrenFolders.map(f => f.dashboard_folder_id), beforeUpdate.dashboard_folder_id]);
      await this.dashboardService.checkAlertsSharedWith(
        await this.dashboardService.getAlertingGroupIdsInDashboards(dashboards.map(d => d.dashboard_id)), folder.group_id);
    }

    const updated = await this.dashboardService.updateDashboardFolder(dashboard_folder_id, folder, user.user_id);
    if (updated) {
      const dashboardFolderObject = await this.dashboardService.getFolder(dashboard_folder_id);
      Audit.log(request, auditEventId.DASHBOARD_FOLDER_EDIT, dashboardFolderObject.label, user.user_id);
      Grafana.check(true, user.user_id).then(async (activated) => {
        if (activated) {
          Grafana.syncFolder('update', { dashboard_folder_id: dashboard_folder_id, label: folder.label }, folder.parent ?? null).catch(e => {
            console.error('Failed to sync dashboard folder to Grafana', e);
          });
        }
      });

      // check if any dashboards inside this folder are default dashboards for someone
      if (beforeUpdate.group_id !== folder.group_id) {
        let dashboardIdsToCheck: string[] = [];
        const childrenFolders = await this.dashboardService.getChildrenFolders(beforeUpdate);
        const dashboards = await this.dashboardService.getDashboardsByFolderIds([...childrenFolders.map(f => f.dashboard_folder_id), beforeUpdate.dashboard_folder_id]);
        for (const dashboard of dashboards) {
          dashboardIdsToCheck.push(dashboard.dashboard_id);
        }
        if (folder.group_id === null) {
          await getDataSource().getRepository(UserEntity).update({
            dashboard_id: In(dashboardIdsToCheck),
            user_id: Not(user.user_id)
          }, {
            dashboard_id: null
          });
        } else {
          const users = await getDataSource().getRepository(UserEntity).find({
            relations: {
              groups: true
            }, where: {
              groups: {
                group_id: folder.group_id
              }
            }
          });
          await getDataSource().getRepository(UserEntity).update({
            dashboard_id: In(dashboardIdsToCheck),
            user_id: Not(In(users.map(u => u.user_id)))
          }, {
            dashboard_id: null
          });
        }
      }


      // send refresh message to UI
      this.dashboardService.refreshDashboardMenu(request, groupsToRefresh).catch(e => {
        console.error("[DashboardMessageEvent] Failed to send message", e);
      });

      return {
        statusCode: HttpStatus.OK,
        message: 'dashboard folder updated',
      };
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'dashboard folder was not updated',
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  @Post('v1/dashboard')
  async saveDashboard(@Req() request: Request, @Body() dashboard: CreateDTO): Promise<CreateResponseDTO> {
    const user = await User.getUserByRequest(request);

    if (user.readonly && (dashboard.group_id !== undefined)) {
      throw new ForbiddenException();
    }

    const saved = await this.dashboardService.saveDashboard({
      ...dashboard,
      type: DASHBOARD_TYPE.global,
      parent: dashboard.parent ? await this.dashboardService.getFolder(dashboard.parent) : null,
    }, user.user_id);
    if (saved) {
      Audit.log(request, auditEventId.DASHBOARD_ADD, dashboard.label, user.user_id);
      Grafana.check(true, user.user_id).then((activated) => {
        if (activated) {
          Grafana.sync(saved.dashboard_id).catch(e => {
            console.error('Failed to sync dashboard to Grafana', e);
          });
        }
      });

      // send refresh message to UI
      this.dashboardService.refreshDashboardMenu(request, [dashboard.group_id]).catch(e => {
        console.error("[DashboardMessageEvent] Failed to send message", e);
      });

      return {
        statusCode: HttpStatus.CREATED,
        message: 'Dashboard successfully saved',
        data: {
          id: saved.dashboard_id,
          label: saved.label,
          parent: dashboard.parent,
        },
      };
    } else {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'The dashboard was not saved',
        data: null,
      };
    }
  }

  @Put('v1/dashboard/:dashboard_id')
  async updateDashboard(@Req() request: Request, @Body() dashboard: UpdateDashboardDTO, @Param('dashboard_id') dashboard_id: string): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (user.readonly
      && !(await this.dashboardService.checkDashboardOwner(dashboard_id, user.user_id))) {
      throw new ForbiddenException();
    }

    if (!await this.dashboardService.checkDashboardOwner(dashboard_id, user.user_id, user.groups.map(g => g.group_id))) {
      throw new ForbiddenException();
    }

    const beforeUpdate = await this.dashboardService.getDashboard(dashboard_id, false);
    let groupsToRefresh = beforeUpdate.group_id ? [beforeUpdate.group_id] : [];
    if (dashboard.group_id && dashboard.group_id !== beforeUpdate.group_id) {
      groupsToRefresh.push(dashboard.group_id);
      await this.dashboardService.checkAlertsSharedWith(
        await this.dashboardService.getAlertingGroupIdsInDashboards([dashboard_id]), dashboard.group_id);
    }

    const updated = await this.dashboardService.updateDashboard(dashboard_id, dashboard, user.user_id);
    if (updated) {
      const dashboardObject = await this.dashboardService.getDashboard(dashboard_id);
      Audit.log(request, auditEventId.DASHBOARD_EDIT, dashboardObject.label, user.user_id);
      Grafana.check(true, user.user_id).then((activated) => {
        if (activated) {
          Grafana.sync(dashboard_id).catch(e => {
            console.error('Failed to sync dashboard to Grafana', e);
          });
        }
      });

      // send refresh message to UI
      this.dashboardService.refreshDashboardMenu(request, groupsToRefresh).catch(e => {
        console.error("[DashboardMessageEvent] Failed to send message", e);
      });

      return {
        statusCode: HttpStatus.OK,
        message: 'dashboard updated',
      };
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'dashboard was not updated',
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  @Get('v1/grafana/test')
  async test(@Req() request: Request): Promise<BasicResponseDTO> {

    const activated = await Grafana.check();
    if (!activated) {
      throw new XormonException('Grafana Integration test failed. Check settings.', HttpStatus.BAD_REQUEST);
    }

    try {
      const tree = await Grafana.getTree();
      if (!tree) {
        throw new XormonException('Grafana Integration test failed. Check settings.', HttpStatus.BAD_REQUEST);
      }
    } catch (e) {
      throw new XormonException('Grafana Integration test failed. Check settings.', HttpStatus.BAD_REQUEST);
    }

    return {
      statusCode: HttpStatus.OK,
      message: "Grafana Integration test was successful"
    };
  }

  @Get('v1/tree')
  async getTree(@Req() request: Request): Promise<DashboardTreeItemResponseDTO> {
    const user = await User.getUserByRequest(request);
    const tree = await this.dashboardService.getTree(user.user_id);

    return {
      statusCode: HttpStatus.OK,
      data: tree
    };
  }

  @Get('v1/grafana/tree')
  async getGrafanaTree(@Req() request: Request): Promise<GrafanaTreeDTO> {

    const activated = await Grafana.check();
    if (!activated) {
      throw new XormonException('Grafana is not activated', HttpStatus.BAD_REQUEST);
    }

    let tree: GrafanaTreeItem[];
    try {
      tree = await Grafana.getTree();
    } catch (e) {
      throw new XormonException('Failed to get Grafana folder tree. ' + e.error, HttpStatus.INTERNAL_SERVER_ERROR);
    }

    return {
      statusCode: HttpStatus.OK,
      data: tree
    };
  }

  @Post('v1/grafana/graph')
  async saveGrafanaGraph(@Req() request: Request, @Body() graph: CreateGrafanaGraphDTO): Promise<BasicResponseDTO> {

    try {
      await Grafana.import('graph', graph, request);
    } catch (e) {
      console.error("Failed to import dashboard graph to Grafana", e);
      throw new XormonException('Failed to import dashboard graph to Grafana', HttpStatus.BAD_REQUEST);
    }

    return {
      statusCode: HttpStatus.CREATED,
      message: 'Dashboard graph successfully imported'
    };
  }

  @Post('v1/grafana/table')
  async saveGrafanaTable(@Req() request: Request, @Body() table: CreateGrafanaTableDTO): Promise<BasicResponseDTO> {

    try {
      await Grafana.import('table', table, request);
    } catch (e) {
      console.error(`[Grafana] Failed to import dashboard table to Grafana`, e);
      throw new XormonException('Failed to import dashboard table to Grafana', HttpStatus.BAD_REQUEST);
    }

    return {
      statusCode: HttpStatus.CREATED,
      message: 'Dashboard table successfully imported'
    };
  }

  @HttpCode(HttpStatus.OK)
  @Post('v1/grafana/find')
  async findGrafanaGraphs(@Req() request: Request, @Body() item: FindDashboardItemDTO): Promise<FindGrafanaItemsDTO> {

    let technology: string = undefined;
    if (!item.url) {
      // alerting table
      const alertingGroup = await getDataSource().getRepository(AlertingGroup).findOneBy({
        alerting_group_id: item.id
      });
      technology = alertingGroup?.hw_type || alertingGroup?.class;
    } else {
      // check license
      technology = await DashboardWrapper.parseUrl(item.url);
    }

    if (!technology) {
      throw new XormonException('Failed to parse technology from the request', HttpStatus.BAD_REQUEST);
    }

    if (technology && !(await License.checkTechnology(technology, true))) {
      throw new ApiLicenseException();
    }

    const dashboards = await getDataSource().getRepository(GrafanaItem).findBy({
      url: item.url,
      tab: item.tab,
      subtab: item.subtab,
      interval: item.interval,
      id: item.id // table id or alerting_group_id
    });

    let gDashboards: FindGrafanaItem[];
    try {
      gDashboards = await Grafana.findDashboards(dashboards);
    } catch (e) {
      throw new XormonException('Failed to find Grafana dashboards. ' + e.error, HttpStatus.INTERNAL_SERVER_ERROR);
    }

    return {
      statusCode: HttpStatus.OK,
      data: gDashboards
    };
  }

  @Post('v1/table/data')
  async getTableData(@Req() request: Request, @Body() tableRequest: DashboardTableDataRequest): Promise<DashboardTableData> {
    const user = await User.getUserByRequest(request, true);

    let table: TableBox | CapacityTableBox | undefined = undefined;

    const dashboardItem = await getDataSource().getRepository(DashboardItem).findOne({
      relations: {
        _page_item: true,
        _alerts: true
      }, where: {
        dashboard_item_id: tableRequest.dashboard_item_id
      }
    });

    if (!dashboardItem) {
      throw new XormonException('Dashboard item not found', HttpStatus.NOT_FOUND);
    }

    if (dashboardItem.type === 'capacity_table') {
      // capacity table
      let capacityTable = await Grafana.getCapacityTableFromUrl(request, dashboardItem._page_item.url, dashboardItem._page_item.tab, dashboardItem._page_item.subtab, dashboardItem._page_item.id, dashboardItem._page_item.tabId);

      // compact
      const firstNumberIndex = capacityTable.header.findIndex(h => h.number);
      const thermometerIndex = capacityTable.header.findIndex(h => h.thermometer === true);

      table = {
        ...capacityTable,
        header: capacityTable.header
          .slice(0, firstNumberIndex)
          .concat(capacityTable.header.slice(thermometerIndex, thermometerIndex + 1)),
        rows: capacityTable.rows.map(r => {
          return r
            .slice(0, firstNumberIndex)
            .concat(r.slice(thermometerIndex, thermometerIndex + 1));
        }),
        summaryRow: capacityTable.summaryRow ? [
          ...capacityTable.summaryRow.slice(0, firstNumberIndex),
          ...capacityTable.summaryRow.slice(thermometerIndex, thermometerIndex + 1)
        ] : undefined,
      };

      // fix order
      let i = 0;
      table.header.forEach(h => {
        h.order = i;
        i++;
      });
      table.rows.map(r => {
        let i = 0;
        return r.map(c => {
          c.order = i;
          i++;
        });
      });

    } else if (dashboardItem.type === 'alerting_table') {
      const settings = await Settings.get({
        keys: ['ALERTING_REPEAT_TIME']
      });

      // alert table, TODO
      const alerts = await getDataSource().getRepository(AlertingGroup).find({
        relations: {
          _dashboard_alerts: true,
          alerts: true
        }, where: [{
          _dashboard_alerts: {
            dashboard_alert_id: In(dashboardItem._alerts.map(a => a.dashboard_alert_id))
          },
          user_id: user.user_id,
          group_id: IsNull(),
        }, {
          _dashboard_alerts: {
            dashboard_alert_id: In(dashboardItem._alerts.map(a => a.dashboard_alert_id))
          },
          group_id: In(user.groups.map(g => g.group_id)),
        }]
      });

      let alertTable = new Table()
        .addHeader({ value: 'Label' })
        .addHeader({ value: 'Status', styleClass: TABLE_STYLE_CLASS.healthStatus })
        .addHeader({ value: 'Severity' })
        .addHeader({ value: 'Last Trigger', unit: UNIT.timestamp, number: true });


      const scoring = {
        [ALERT_LEVEL.undefined]: 1,
        [ALERT_LEVEL.info]: 2,
        [ALERT_LEVEL.warning]: 3,
        [ALERT_LEVEL.minor]: 4,
        [ALERT_LEVEL.major]: 5,
        [ALERT_LEVEL.critical]: 6
      };

      let rows: ITableColumn[][] = [];
      for (const alert of alerts) {
        // find triggered with the highest severity
        const triggeredAlerts = alert.alerts?.filter(a => a.triggered > (Date.now() / 1000) - (a.repeat !== undefined && a.repeat !== null ? a.repeat : +settings.ALERTING_REPEAT_TIME) * 60).sort((a, b) => scoring[b.level] - scoring[a.level]);
        const triggeredAlert = triggeredAlerts?.length > 0 ? triggeredAlerts[0] : null;
        //const triggeredAlert = alert.alerts?.find(a => a.triggered > (Date.now() / 1000) - a.repeat * 60);
        const status = alert.disabled ? STATUS.UNDEFINED : triggeredAlert ? STATUS.CRITICAL : STATUS.OK;
        rows.push([
          { value: alert.label, order: 0 },
          { value: status, order: 1, bgStatus: status },
          { value: triggeredAlert && !alert.disabled ? triggeredAlert.level : "", order: 2 },
          { value: triggeredAlert && !alert.disabled ? triggeredAlert.triggered : "", order: 3 },
        ]);
      }
      // sort by bgStatus, STATUS.CRITICAL first, STATUS.UNDEFINED last, then by last triggered, then by label
      rows.sort((a, b) => {
        if (a[1].bgStatus === STATUS.UNDEFINED && b[1].bgStatus !== STATUS.UNDEFINED) {
          return 1;
        } else if (a[1].bgStatus !== STATUS.UNDEFINED && b[1].bgStatus === STATUS.UNDEFINED) {
          return -1;
        } else if (a[1].bgStatus === STATUS.CRITICAL && b[1].bgStatus !== STATUS.CRITICAL) {
          return -1;
        } else if (a[1].bgStatus !== STATUS.CRITICAL && b[1].bgStatus === STATUS.CRITICAL) {
          return 1;
        } else {
          return (b[3].value as number) - (a[3].value as number) || (a[0].value as string).localeCompare((b[0].value) as string);
        }
      });
      alertTable.addRows(rows);

      table = alertTable.generateBox();
    }

    return {
      statusCode: HttpStatus.OK,
      data: table
    };
  }

  @Get('v1/custom_graphs')
  async getCustomGraphs(@Req() request: Request): Promise<DashboardCustomGraphPreviewDTO> {
    const user = await User.getUserByRequest(request, true);
    const customGraphs = await this.dashboardService.getCustomGraphs(user.user_id);
    return {
      statusCode: HttpStatus.OK,
      data: customGraphs
    };
  }

  @Get('v1/custom_graph/:custom_graph_id')
  async getCustomGraph(@Req() request: Request, @Param('custom_graph_id') customGraphId: string): Promise<DashboardCustomGraphResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    const customGraph = await this.dashboardService.getCustomGraphById(customGraphId, user.user_id);
    return {
      statusCode: HttpStatus.OK,
      data: customGraph
    };
  }

  @Post('v1/custom_graph')
  async saveCustomGraph(@Req() request: Request, @Body() customGraph: CreateDashboardCustomGraphDTO): Promise<DashboardCustomGraphResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    const savedCustomGraph = await this.dashboardService.saveCustomGraph({
      ...customGraph,
      width: 2,
      height: 2
    }, user.user_id);

    if (savedCustomGraph) {
      //Audit.log(request, auditEventId.CUSTOM_GRAPH_SAVE, savedCustomGraph.label, user.user_id);
      return {
        statusCode: HttpStatus.CREATED,
        message: 'Custom graph successfully saved',
        data: savedCustomGraph,
      };
    } else {
      throw new XormonException('The custom graph was not saved', HttpStatus.BAD_REQUEST);
    }
  }

  @Put('v1/custom_graph/:custom_graph_id')
  async updateCustomGraph(@Req() request: Request, @Body() customGraph: CreateDashboardCustomGraphDTO, @Param('custom_graph_id') customGraphId: string): Promise<DashboardCustomGraphResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    const updated = await this.dashboardService.saveCustomGraph({
      ...customGraph,
      width: 2,
      height: 2,
      custom_graph_id: customGraphId
    }, user.user_id);

    if (updated) {
      //Audit.log(request, auditEventId.CUSTOM_GRAPH_EDIT, customGraph.label, user.user_id);
      return {
        statusCode: HttpStatus.OK,
        message: 'Custom graph successfully updated',
        data: updated
      };
    } else {
      throw new XormonException('The custom graph was not updated', HttpStatus.BAD_REQUEST);
    }
  }

  @Delete('v1/custom_graph/:custom_graph_id')
  async deleteCustomGraph(@Req() request: Request, @Param('custom_graph_id') customGraphId: string): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    const deleted = await this.dashboardService.deleteCustomGraph(customGraphId, user.user_id);

    if (deleted) {
      //Audit.log(request, auditEventId.CUSTOM_GRAPH_DELETE, '', user.user_id);
      return {
        statusCode: HttpStatus.OK,
        message: 'Custom graph successfully deleted',
      };
    } else {
      throw new XormonException('The custom graph was not deleted', HttpStatus.BAD_REQUEST);
    }
  }

  @Post('v1/template')
  async applyTemplate(@Req() request: Request, @Body() template: ApplyTemplateDTO): Promise<BasicResponseDTO> {
    try {
      await this.dashboardService.applyTemplate(template, request);
      return {
        statusCode: HttpStatus.OK,
        message: 'Template successfully applied',
      };
    } catch (e) {
      if (e instanceof XormonException) {
        throw e;
      }
      console.error(`[Dashboard Template] Failed to apply template: ${e.message}`, e);
      throw new XormonException('Failed to apply template', HttpStatus.BAD_REQUEST);
    }
  }

  // @deprecated, use saveItem instead
  @Post('v1/graph')
  async saveGraph(@Req() request: Request, @Body() graph: CreateDashboardItemDTO): Promise<CreateResponseDTO> {
    return this.saveItem(request, { ...graph, type: 'graph' });
  }

  @Post('v1/alert')
  async saveAlert(@Req() request: Request, @Body() alert: CreateDashboardAlertDTO): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (user.readonly
      && !(await this.dashboardService.checkDashboardGroupOwner(alert.dashboard_group_id, user.user_id))) {
      throw new ForbiddenException();
    }

    const dashboard = await this.dashboardService.getDashboardByGroup(alert.dashboard_group_id);
    if (!dashboard) {
      throw new NotFoundException('Dashboard not found for the given dashboard group');
    }

    await this.dashboardService.checkAlertsSharedWith([alert.alerting_group_id], dashboard.group_id);

    try {
      await this.dashboardService.saveAlert(alert);
    } catch (error) {
      console.error('Error saving alert to dashboard:', error);
      throw new XormonException('Failed to save alert to dashboard', HttpStatus.INTERNAL_SERVER_ERROR);
    }

    return {
      statusCode: HttpStatus.CREATED,
      message: 'Alert successfully added to dashboard',
      data: null,
    };
  }

  @Post('v1/item')
  async saveItem(@Req() request: Request, @Body() item: CreateDashboardItemDTO): Promise<CreateResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (user.readonly
      && !(await this.dashboardService.checkDashboardGroupOwner(item.dashboard_group_id, user.user_id))) {
      throw new ForbiddenException();
    }

    const dashboard = await this.dashboardService.getDashboardByGroup(item.dashboard_group_id);
    if (!dashboard) {
      throw new NotFoundException('Dashboard not found for the given dashboard group');
    }

    let saved: DashboardItem | null = null;
    if (item.type === 'alerting_table') {
      await this.dashboardService.checkAlertsSharedWith([item.id], dashboard.group_id);
      saved = await this.dashboardService.saveAlert({
        dashboard_group_id: item.dashboard_group_id,
        alerting_group_id: item.id,
      });
    } else {
      saved = await this.dashboardService.saveItem({ ...item, width: 2, height: 2 });
    }

    if (item.type === 'graph') {
      Audit.log(request, auditEventId.GRAPH_TO_DASHBOARD_ADD, dashboard.label, user.user_id);
    }
    if (item.type === 'capacity_table') {
      Audit.log(request, auditEventId.TABLE_TO_DASHBOARD_ADD, dashboard.label, user.user_id);
    }

    if (saved) {
      if (item.type === 'graph') {
        Grafana.check(true, user.user_id).then((activated) => {
          if (activated) {
            Grafana.sync(undefined, saved.dashboard_item_id).catch(e => {
              console.error('Failed to sync dashboard to Grafana', e);
            });
          }
        });
      }
      // TODO Grafana table sync?

      // send refresh message to UI
      this.dashboardService.refreshDashboardMenu(request, [dashboard.group_id]).catch(e => {
        console.error("[DashboardMessageEvent] Failed to send message", e);
      });

      return {
        statusCode: HttpStatus.CREATED,
        message: 'Dashboard item successfully saved',
        data: {
          id: saved.dashboard_item_id,
        },
      };
    } else {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'The dashboard item was not saved',
        data: null,
      };
    }
  }

  // @deprecated, use findItems instead
  @Post('v1/graph/find')
  async findGraphs(@Req() request: Request, @Body() graph: FindDashboardItemDTO): Promise<FindItemsDTO> {
    return this.findItems(request, graph);
  }

  // @deprecated, use findItems instead, delete this before branch merge
  @Get('v1/alert/find')
  async findAlerts(@Req() request: Request): Promise<FindItemsDTO> {
    const user = await User.getUserByRequest(request, true);

    const foundItems = await this.dashboardService.findAlertItems(user.user_id, user.groups.map(g => g.group_id));

    let items: FindItem[] = [];
    for (const foundItem of foundItems) {
      const folders = await this.dashboardService.getParentsFolders(foundItem._dashboard_item.dashboard_group.dashboard.parent);

      items.push({
        //dashboard_alert_id: foundItem.dashboard_alert_id,
        alerting_group_id: foundItem.alerting_group_id,
        alerting_shared_group_id: foundItem._alerting_group?.group_id ?? undefined,
        //dashboard_item_id: foundItem._dashboard_item.dashboard_item_id,
        dashboard_item_id: foundItem.dashboard_alert_id, // its actually a dashboard_alert_id
        dashboard_group: {
          label: foundItem._dashboard_item.dashboard_group.label,
          dashboard_group_id: foundItem._dashboard_item.dashboard_group.dashboard_group_id,
        },
        dashboard: {
          label: foundItem._dashboard_item.dashboard_group.dashboard.label,
          dashboard_id: foundItem._dashboard_item.dashboard_group.dashboard.dashboard_id,
        },
        group_id: foundItem._dashboard_item.dashboard_group.dashboard.group_id,
        path: this.dashboardService.getFullPath(folders),
        type: 'alerting_table',
      });
    }

    return {
      statusCode: HttpStatus.OK,
      data: items,
    };
  }

  @Post('v1/item/find')
  async findItems(@Req() request: Request, @Body() findItem: FindDashboardItemDTO): Promise<FindItemsDTO> {
    if (findItem.type === 'alerting_table') {
      return this.findAlerts(request);
    } else {
      if (!findItem.url || !findItem.tab) {
        throw new XormonException('Missing required parameters: url and tab are required', HttpStatus.BAD_REQUEST);
      }
    }

    const user = await User.getUserByRequest(request, true);

    // Patrik's magic from dashboard.service
    if (findItem?.url.includes("&group_id=")) {
      findItem.url = findItem.url.split("&group_id=")[0];
    }

    const foundItems = await this.dashboardService.findItems(findItem.url, findItem.tab, user.user_id, findItem.interval ? findItem.interval : undefined, user.groups.map(g => g.group_id), findItem.subtab, findItem.tabId, findItem.type);

    let items: FindItem[] = [];
    for (const foundItem of foundItems) {
      const folders = await this.dashboardService.getParentsFolders(foundItem.dashboard_group.dashboard.parent);

      items.push({
        dashboard_item_id: foundItem.dashboard_item_id,
        dashboard_group: {
          label: foundItem.dashboard_group.label,
          dashboard_group_id: foundItem.dashboard_group.dashboard_group_id,
        },
        dashboard: {
          label: foundItem.dashboard_group.dashboard.label,
          dashboard_id: foundItem.dashboard_group.dashboard.dashboard_id,
        },
        interval: foundItem._page_item?.interval,
        group_id: foundItem.dashboard_group.dashboard.group_id,
        type: foundItem.type,
        path: this.dashboardService.getFullPath(folders),
        legend: foundItem.options?.legend,
      });
    }

    return {
      statusCode: HttpStatus.OK,
      data: items,
    };
  }

  // @deprecated, use updateDashboardItem instead
  @Put('v1/graph/:dashboard_item_id')
  async updateDashboardGraph(
    @Req() request: Request,
    @Body() graph: UpdateDashboardItemDTO,
    @Param('dashboard_item_id') dashboard_item_id: string
  ): Promise<BasicResponseDTO> {
    return this.updateDashboardItem(request, graph, dashboard_item_id);
  }

  @Put('v1/item/:dashboard_item_id')
  async updateDashboardItem(
    @Req() request: Request,
    @Body() dashItem: UpdateDashboardItemDTO,
    @Param('dashboard_item_id') dashboard_item_id: string
  ): Promise<DashboardItemResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    // TODO is this check enough?
    if (user.readonly && !await this.dashboardService.checkDashboardGroupOwner(dashItem.dashboard_group_id, user.user_id)) {
      throw new ForbiddenException();
    }
    // if (user.readonly && !await this.dashboardService.checkDashboardOwner(group.dashboard_id, user.user_id)) {
    //   throw new ForbiddenException();
    // }

    const alert = await this.dashboardService.getDashboardAlerting(dashboard_item_id);
    const dashboardAlertId = alert ? alert.dashboard_alert_id : undefined;
    if (alert) {
      dashboard_item_id = alert.dashboard_item_id;
    }

    const item = await this.dashboardService.getDashboardItem(dashboard_item_id, true, true);

    const dashboardBeforeUpdate = await this.dashboardService.getDashboardByDashboardItem(dashboard_item_id);

    let groupsToRefresh = dashboardBeforeUpdate.group_id ? [dashboardBeforeUpdate.group_id] : [];
    const dashboardAfterUpdate = await this.dashboardService.getDashboardByGroupWithItems(dashItem.dashboard_group_id);
    if (dashboardAfterUpdate.group_id && dashboardAfterUpdate.group_id !== dashboardBeforeUpdate.group_id) {
      groupsToRefresh.push(dashboardAfterUpdate.group_id);
    }

    // only a move into another user group can expose alerts; in-place updates keep whatever is there
    if (item.type === 'alerting_table' && dashboardAfterUpdate.group_id !== dashboardBeforeUpdate.group_id) {
      await this.dashboardService.checkAlertsSharedWith(
        dashboardAlertId ? [alert.alerting_group_id] : item._alerts.map(a => a.alerting_group_id),
        dashboardAfterUpdate.group_id);
    }

    const targetGroupWithAlertingTable = item.dashboard_group_id !== dashItem.dashboard_group_id && item.type === 'alerting_table'
      ? dashboardAfterUpdate.dashboard_groups.find(g => g.dashboard_items.some(i => i.type === 'alerting_table'))
      : undefined;

    let updated = false;
    let newDashboardItemId: string;
    if (targetGroupWithAlertingTable) {
      const newDashboardItem = targetGroupWithAlertingTable.dashboard_items.find(i => i.type === 'alerting_table');
      if (dashboardAlertId) {
        // moving one alert group
        await this.dashboardService.updateAlert(newDashboardItem?.dashboard_item_id, dashboardAlertId);
      } else {
        // moving the whole alerting table
        // if the new dashboard group already has an alerting table -> merge
        const alertingGroupIds = item._alerts.map(a => a.alerting_group_id);
        await this.dashboardService.saveAlerts(newDashboardItem.dashboard_item_id, alertingGroupIds);
        updated = await this.dashboardService.deleteDashboardItem(dashboard_item_id);
        newDashboardItemId = newDashboardItem.dashboard_item_id;
      }
    } else {
      if (dashboardAlertId) {
        await this.dashboardService.saveAlert({
          dashboard_group_id: dashItem.dashboard_group_id,
          alerting_group_id: alert.alerting_group_id
        });
        updated = true;
      } else {
        updated = await this.dashboardService.updateDashboardItem(dashboard_item_id, dashItem);
      }
    }

    if (updated) {
      if (item.type === 'graph') {
        Audit.log(request, auditEventId.GRAPH_TO_DASHBOARD_EDIT, dashboardAfterUpdate.label, user.user_id);
      }
      if (item.type === 'capacity_table') {
        Audit.log(request, auditEventId.TABLE_TO_DASHBOARD_EDIT, dashboardAfterUpdate.label, user.user_id);
      }

      Grafana.check(true, user.user_id).then((activated) => {
        if (activated) {
          // if the graph was moved to another dashboard, sync both dashboards
          if (dashboardBeforeUpdate.dashboard_id !== dashboardAfterUpdate.dashboard_id) {
            Grafana.sync(dashboardBeforeUpdate.dashboard_id).catch(e => {
              console.error('Failed to sync dashboard to Grafana', e);
            });
          }
          Grafana.sync(undefined, dashboard_item_id).catch(e => {
            console.error('Failed to sync dashboard to Grafana', e);
          });
        }
      });

      // send refresh message to UI
      this.dashboardService.refreshDashboardMenu(request, groupsToRefresh).catch(e => {
        console.error("[DashboardMessageEvent] Failed to send message", e);
      });

      return {
        statusCode: HttpStatus.OK,
        message: 'Dashboard graph updated',
        data: {
          dashboard_item_id: newDashboardItemId ?? dashboard_item_id,
          dashboard_group_id: dashItem.dashboard_group_id ?? item.dashboard_group_id,
          width: dashItem.width ?? item.width,
          height: dashItem.height ?? item.height,
          type: item.type as DashboardItemType,
          x: dashItem.x ?? item.x,
          y: dashItem.y ?? item.y,
        },
      };
    } else {
      throw new XormonException('Updating dashboard graph failed', HttpStatus.BAD_REQUEST);
    }
    // } else {
    //   return {
    //     statusCode: HttpStatus.BAD_REQUEST,
    //     message: 'Resorting graphs failed',
    //   };
    // }
  }

  // @deprecated, use deleteDashboardItem instead
  @Delete('v1/graph/:dashboard_item_id')
  async deleteDashboardGraph(@Req() request: Request, @Param('dashboard_item_id') dashboard_item_id: string): Promise<BasicResponseDTO> {
    return this.deleteDashboardItem(request, dashboard_item_id);
  }

  @Delete('v1/alert/:dashboard_alert_id')
  async deleteDashboardAlerting(@Req() request: Request, @Param('dashboard_alert_id') dashboard_alert_id: string): Promise<BasicResponseDTO> {
    const alert = await this.dashboardService.getDashboardAlerting(dashboard_alert_id);
    if (!alert) {
      throw new NotFoundException('Dashboard alert not found');
    }

    const user = await User.getUserByRequest(request, true);
    if (alert._dashboard_item?.dashboard_group.dashboard.user_id !== user.user_id && !user.groups.some(g => g.group_id === alert._dashboard_item?.dashboard_group.dashboard.group_id)) {
      throw new ForbiddenException();
    }

    const item = await this.dashboardService.getDashboardItem(alert._dashboard_item.dashboard_item_id, false, true);
    if (item._alerts?.length === 1) {
      return this.deleteDashboardItem(request, item.dashboard_item_id);
    } else {
      const deleted = await this.dashboardService.deleteDashboardAlert(dashboard_alert_id);
      if (deleted) {
        return {
          statusCode: HttpStatus.OK,
          message: 'Dashboard alert deleted',
        };
      } else {
        throw new XormonException('The dashboard alert was not deleted', HttpStatus.BAD_REQUEST);
      }
    }
  }

  @Delete('v1/item/:dashboard_item_id')
  async deleteDashboardItem(@Req() request: Request, @Param('dashboard_item_id') dashboard_item_id: string): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    let item: DashboardItem | null = null;
    const alert = await this.dashboardService.getDashboardAlerting(dashboard_item_id);
    if (alert) {
      const dashboard_alert_id = alert.dashboard_alert_id;
      dashboard_item_id = alert._dashboard_item.dashboard_item_id;

      // if the item is an alerting table, check if the user has permission to delete it
      if (alert._dashboard_item?.dashboard_group.dashboard.user_id !== user.user_id && !user.groups.some(g => g.group_id === alert._dashboard_item?.dashboard_group.dashboard.group_id)) {
        throw new ForbiddenException();
      }

      item = await this.dashboardService.getDashboardItem(dashboard_item_id, false, true);

      if (item._alerts?.length > 1) {
        const deleted = await this.dashboardService.deleteDashboardAlert(dashboard_alert_id);
        if (deleted) {
          return {
            statusCode: HttpStatus.OK,
            message: 'Dashboard alert deleted',
          };
        } else {
          throw new XormonException('The dashboard alert was not deleted', HttpStatus.BAD_REQUEST);
        }
      }

      // else continue to delete the whole item if it's the last alert in the table
    }

    if (!item) {
      item = await this.dashboardService.getDashboardItem(dashboard_item_id, false, true);
    }

    if (user.readonly && !await this.dashboardService.checkDashboardGroupOwner(item.dashboard_group_id, user.user_id)) {
      throw new ForbiddenException();
    }

    const dashboard = await this.dashboardService.getDashboardByGroup(item.dashboard_group_id);

    if (await this.dashboardService.deleteDashboardItem(dashboard_item_id)) {
      Grafana.check(true, user.user_id).then((activated) => {
        if (activated) {
          Grafana.sync(undefined, undefined, item.dashboard_group_id).catch(e => {
            console.error('Failed to sync dashboard to Grafana', e);
          });
        }
      });

      if (item.type === 'capacity_table') {
        Audit.log(request, auditEventId.TABLE_TO_DASHBOARD_DELETE, dashboard.label, user.user_id);
      }
      if (item.type === 'graph') {
        Audit.log(request, auditEventId.GRAPH_TO_DASHBOARD_DELETE, dashboard.label, user.user_id);
      }

      // send refresh message to UI
      this.dashboardService.refreshDashboardMenu(request, [dashboard.group_id]).catch(e => {
        console.error("[DashboardMessageEvent] Failed to send message", e);
      });
      return {
        statusCode: HttpStatus.OK,
        message: 'Dashboard item deleted',
      };
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'dashboard item was not deleted',
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  @Get('v1/group')
  async getGroups(@Req() request: Request, @Query('dashboard_id') dashboard_id?: string): Promise<DashboardGroupsDTO> {
    const user = await User.getUserByRequest(request, true);

    if (dashboard_id && !await this.dashboardService.checkDashboardOwner(dashboard_id, user.user_id, user.groups.map(g => g.group_id))) {
      throw new ForbiddenException();
    }

    const groups = dashboard_id ? await this.dashboardService.getDashboardGroups(dashboard_id) : await this.dashboardService.getAllGroups();
    let reformattedGroups = groups.map((group) => {
      return {
        label: group.label,
        dashboard_id: group.dashboard_id,
        dashboard_group_id: group.dashboard_group_id,
      };
    });
    return {
      statusCode: HttpStatus.CREATED,
      data: reformattedGroups,
    };
  }

  @Post('v1/group')
  async saveGroup(@Req() request: Request, @Body() group: CreateDTO): Promise<CreateResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (user.readonly) {
      if (!group.parent || !await this.dashboardService.checkDashboardOwner(group.parent, user.user_id)) {
        throw new ForbiddenException();
      }
    }

    if (group.parent && !await this.dashboardService.checkDashboardOwner(group.parent, user.user_id, user.groups.map(g => g.group_id))) {
      throw new ForbiddenException();
    }

    if (await this.dashboardService.groupLabelAlreadyExists(group.label, group.parent)) {
      throw new XormonException('Dashboard group label already exists', HttpStatus.BAD_REQUEST);
    }

    const saved = await this.dashboardService.saveGroup({
      label: group.label,
      dashboard_id: group.parent,
      width: 6,
      height: 2,
    });
    if (saved) {
      Audit.log(request, auditEventId.DASHBOARD_GROUP_ADD, group.label, user.user_id);

      const dashboard = await this.dashboardService.getDashboardByGroup(saved.dashboard_group_id);

      // send refresh message to UI
      this.dashboardService.refreshDashboardMenu(request, [dashboard.group_id]).catch(e => {
        console.error("[DashboardMessageEvent] Failed to send message", e);
      });

      return {
        statusCode: HttpStatus.CREATED,
        message: 'Dashboard group successfully saved',
        data: {
          id: saved.dashboard_group_id,
          label: saved.label,
          parent: saved.dashboard_id,
        },
      };
    } else {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'The dashboard group was not saved',
        data: null,
      };
    }
  }

  @Put('v1/group/:dashboard_group_id')
  async updateDashboardGroup(
    @Req() request: Request,
    @Body() group: UpdateDashboardGroupDTO,
    @Param('dashboard_group_id') dashboard_group_id: string
  ): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (user.readonly && !await this.dashboardService.checkDashboardGroupOwner(dashboard_group_id, user.user_id)) {
      throw new ForbiddenException();
    }
    if (user.readonly && !await this.dashboardService.checkDashboardOwner(group.dashboard_id, user.user_id)) {
      throw new ForbiddenException();
    }

    if (await this.dashboardService.groupLabelAlreadyExists(group.label, group.dashboard_id, dashboard_group_id)) {
      throw new XormonException('Dashboard group label already exists', HttpStatus.BAD_REQUEST);
    }

    const dashboardBeforeUpdate = await this.dashboardService.getDashboardByGroup(dashboard_group_id);
    let groupsToRefresh = dashboardBeforeUpdate.group_id ? [dashboardBeforeUpdate.group_id] : [];
    if (dashboardBeforeUpdate.dashboard_id !== group.dashboard_id) {
      const dashboardAfterUpdate = await this.dashboardService.getDashboard(group.dashboard_id, false);
      if (dashboardAfterUpdate.group_id !== dashboardBeforeUpdate.group_id) {
        await this.dashboardService.checkAlertsSharedWith(
          await this.dashboardService.getAlertingGroupIdsInGroups([dashboard_group_id]), dashboardAfterUpdate.group_id);
      }
      if (dashboardAfterUpdate.group_id && dashboardAfterUpdate.group_id !== dashboardBeforeUpdate.group_id) {
        groupsToRefresh.push(dashboardAfterUpdate.group_id);
      }
    }

    const sorted = await this.dashboardService.resortGroup(dashboard_group_id, group.dashboard_id, group.x, group.y);
    if (sorted) {
      const updated = await this.dashboardService.updateDashboardGroup(dashboard_group_id, group);

      // send refresh message to UI
      this.dashboardService.refreshDashboardMenu(request, groupsToRefresh).catch(e => {
        console.error("[DashboardMessageEvent] Failed to send message", e);
      });

      if (updated) {
        const groupObject = await this.dashboardService.getDashboardGroup(dashboard_group_id);
        Audit.log(request, auditEventId.DASHBOARD_GROUP_EDIT, groupObject.label, user.user_id);
        return {
          statusCode: HttpStatus.OK,
          message: 'Dashboard group updated',
        };
      } else {
        return {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'Updating group failed',
        };
      }
    } else {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'Resorting groups failed',
      };
    }
  }

  @Delete('v1/group/:dashboard_group_id')
  async deleteDashboardGroup(@Req() request: Request, @Param('dashboard_group_id') dashboard_group_id: string): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (user.readonly && !await this.dashboardService.checkDashboardGroupOwner(dashboard_group_id, user.user_id)) {
      throw new ForbiddenException();
    }

    const dashboard = await this.dashboardService.getDashboardByGroup(dashboard_group_id);

    if (await this.dashboardService.deleteDashboardGroup(dashboard_group_id)) {

      // send refresh message to UI
      this.dashboardService.refreshDashboardMenu(request, [dashboard.group_id]).catch(e => {
        console.error("[DashboardMessageEvent] Failed to send message", e);
      });

      for (const dashBoardGroup of dashboard.dashboard_groups) {
        Audit.log(request, auditEventId.DASHBOARD_GROUP_DELETE, dashBoardGroup.label, user.user_id);
      }

      return {
        statusCode: HttpStatus.OK,
        message: 'Dashboard group deleted',
      };
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'dashboard group was not deleted',
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  @Get('v1/folder')
  async getDashboardFolders(@Req() request: Request): Promise<DashboardFolder[]> {
    const user = await User.getUserByRequest(request);

    return await this.dashboardService.getAllFolders(user.user_id, user.groups.map(g => g.group_id));
  }

  @Get('v1/folder/:dashboard_folder_id')
  async getDashboardFolder(@Req() request: Request, @Param('dashboard_folder_id') dashboard_folder_id: string): Promise<DashboardFolder> {
    const user = await User.getUserByRequest(request, true);

    if (!await this.dashboardService.checkDashboardFolderOwner(dashboard_folder_id, user.user_id, user.groups.map(g => g.group_id))) {
      throw new ForbiddenException();
    }

    const folder = await this.dashboardService.getFolder(dashboard_folder_id);
    return await this.dashboardService.getFolders(folder);
  }

  @Get('v1/menu')
  async getMenu(@Req() request: Request): Promise<MenuResponseDTO> {
    const user = await User.getUserByRequest(request);
    let items: MenuItem[] = [];

    // global health status
    items.push({
      isLeaf: true,
      itemId: HEALTH_STATUS_ITEM_ID,
      pageType: 'health-status',
      url: '/api/dashboard/v1/health-status',
      title: 'Health Status'
    });

    items.push({
      isLeaf: false,
      itemId: HEATMAP_FOLDER_ITEM_ID,
      pageType: HEATMAP_FOLDER_ITEM_ID,
      url: '/api/custom_group/v1/menu/dashboard',
      title: 'Heatmap Cust. Grp.',
    });

    // global heatmap
    items.push({
      isLeaf: true,
      itemId: HEATMAP_ITEM_ID,
      pageType: 'heatmap',
      url: '/api/dashboard/v1/heatmap',
      title: 'Heatmap'
    });

    const dashboards = await this.dashboardService.getDashboards(null, user.user_id);
    dashboards.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    for (const dashboard of dashboards) {
      items.push({
        isLeaf: true,
        itemId: dashboard.dashboard_id,
        pageType: 'dashboard',
        url: '/api/dashboard/v1/menu/dashboard/' + dashboard.dashboard_id,
        title: dashboard.label,
        styleClass: user.dashboard_id === dashboard.dashboard_id ? MENU_STYLE_CLASS.star : undefined
      });
    }
    const dashboard_folders = await this.dashboardService.getDashboardFolders(null, user.user_id);
    dashboard_folders.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    for (const dashboard_folder of dashboard_folders) {
      items.push({
        isLeaf: false,
        itemId: dashboard_folder.dashboard_folder_id,
        pageType: 'dashboard_folder',
        url: '/api/dashboard/v1/menu/folder/' + dashboard_folder.dashboard_folder_id,
        title: dashboard_folder.label,
      });
    }

    return {
      statusCode: HttpStatus.OK,
      data: items,
    };
  }

  @Get('v1/menu/groups')
  async getGroupsMenu(@Req() request: Request): Promise<GroupDashboardFoldersDTO> {
    const user = await User.getUserByRequest(request, true);
    let groupDashboardFolders: GroupDashboardFolder[] = [];

    const dashboards = await this.dashboardService.getRootGroupDashboards(user.groups.map(g => g.group_id));
    dashboards.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    const dashboard_folders = await this.dashboardService.getDashboardFolders(null, undefined, user.groups.map(g => g.group_id));
    dashboard_folders.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (const group of user.groups) {
      groupDashboardFolders.push({
        group_id: group.group_id,
        title: group.name,
        children: dashboards.filter(d => d.group_id === group.group_id).map(dashboard => {
          return {
            isLeaf: true,
            itemId: dashboard.dashboard_id,
            pageType: 'dashboard',
            url: '/api/dashboard/v1/menu/dashboard/' + dashboard.dashboard_id,
            title: dashboard.label,
            styleClass: user.dashboard_id === dashboard.dashboard_id ? MENU_STYLE_CLASS.star : undefined
          } as MenuItem;
        }).concat(dashboard_folders.filter(d => d.group_id === group.group_id).map(dashboard_folder => {
          return {
            isLeaf: false,
            itemId: dashboard_folder.dashboard_folder_id,
            pageType: 'dashboard_folder',
            url: '/api/dashboard/v1/menu/folder/' + dashboard_folder.dashboard_folder_id,
            title: dashboard_folder.label,
          } as MenuItem;
        }))
      });
    }

    return {
      statusCode: HttpStatus.OK,
      data: groupDashboardFolders,
    };
  }

  @Get('v1/menu/folder/:dashboard_folder_id')
  async getMenuFolder(@Req() request: Request, @Param('dashboard_folder_id') dashboard_folder_id: string): Promise<MenuResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (!await this.dashboardService.checkDashboardFolderOwner(dashboard_folder_id, user.user_id, user.groups.map(g => g.group_id))) {
      throw new ForbiddenException();
    }

    const folder = await this.dashboardService.getFolder(dashboard_folder_id);
    let items: MenuItem[] = [];
    const dashboards = await this.dashboardService.getDashboards(dashboard_folder_id, !folder.group_id ? user.user_id : undefined, folder.group_id ? [folder.group_id] : undefined);
    dashboards.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    for (const dashboard of dashboards) {
      items.push({
        isLeaf: true,
        itemId: dashboard.dashboard_id,
        pageType: 'dashboard',
        url: '/api/dashboard/v1/menu/dashboard/' + dashboard.dashboard_id,
        title: dashboard.label,
        styleClass: user.dashboard_id === dashboard.dashboard_id ? MENU_STYLE_CLASS.star : undefined
      });
    }
    const dashboard_folders = await this.dashboardService.getDashboardFolders(folder, !folder.group_id ? user.user_id : undefined, folder.group_id ? [folder.group_id] : undefined);
    dashboard_folders.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    for (const dashboard_folder of dashboard_folders) {
      items.push({
        isLeaf: false,
        itemId: dashboard_folder.dashboard_folder_id,
        pageType: 'dashboard_folder',
        url: '/api/dashboard/v1/menu/folder/' + dashboard_folder.dashboard_folder_id,
        title: dashboard_folder.label,
      });
    }

    return {
      statusCode: HttpStatus.OK,
      data: items,
    };
  }

  /** getPath default dashboard*/
  @Get('v1/menu/getpath/default')
  async getPathDefault(@Req() request: Request): Promise<MenuResponseDTO> {
    const user = await User.getUserByRequest(request);

    const dashboard = await this.dashboardService.getDashboardDefault(user.user_id);
    if (dashboard) {
      return this.getPath(request, dashboard.dashboard_id);
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.NOT_FOUND,
          message: DEFAULT_DASHBOARD_NOT_FOUND_MSG,
          error: 'not found',
        },
        HttpStatus.NOT_FOUND
      );
    }
  }

  /** getPath */
  @Get('v1/menu/getpath/:dashboard_id')
  async getPath(
    @Req() request: Request,
    @Param('dashboard_id') dashboard_id: string
  ): Promise<MenuResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    // custom group heatmap dash
    const cgCheck = await this.customGroupService.getCustomGroup(dashboard_id);
    if (cgCheck) {
      const menuItems = await this.getMenu(request);
      const cgFolder = menuItems.data.find(item => item.pageType === 'heatmap_folder');
      cgFolder.children = await this.customGroupService.getCustomGroupDashboardFolder(user.user_id);
      return menuItems;
    }

    if (!await this.dashboardService.checkDashboardOwner(dashboard_id, user.user_id, user.groups.map(g => g.group_id))) {
      throw new ForbiddenException();
    }

    let menuItems: MenuItem[] = [];
    const dashboard = await this.dashboardService.getDashboard(dashboard_id);
    if (!dashboard.parent) {
      return this.getMenu(request);
    }
    const dashboardFolder = await this.dashboardService.getFolder(dashboard.parent.dashboard_folder_id);
    const parentsIds = await this.dashboardService.getParentsIds(dashboardFolder);
    if (dashboard.group_id) {
      const menu = (await this.getGroupsMenu(request)).data;
      const group = menu.find(m => m.group_id === dashboard.group_id);
      const groupItems = group?.children;
      menuItems = [{ ...group, children: await this.findDashboard(request, groupItems, parentsIds) }];
    } else {
      menuItems = await this.findDashboard(request, (await this.getMenu(request)).data, parentsIds);
    }

    return {
      statusCode: HttpStatus.OK,
      data: menuItems,
    };
  }

  async findDashboard(request, menuItems: MenuItem[], parents: string[]): Promise<MenuItem[]> {
    for (const menuItem of menuItems) {
      if (menuItem.pageType === "dashboard_folder" && parents.includes(menuItem.itemId)) {
        menuItem.children = await this.findDashboard(request, (await this.getMenuFolder(request, menuItem.itemId)).data, parents);
      }
    }
    return menuItems;
  }

  @Get('v1/menu/dashboard/:dashboard_id')
  async getMenuDashboard(@Req() request: Request, @Param('dashboard_id') dashboard_id: string): Promise<PageResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (!await this.dashboardService.checkDashboardOwner(dashboard_id, user.user_id, user.groups.map(g => g.group_id))) {
      throw new ForbiddenException();
    }

    const dashboard = await this.dashboardService.getDashboard(dashboard_id);

    let promises = [];
    let dashboardGroups: DashboardGroup[] = [];
    for (const dashboardGroup of dashboard.dashboard_groups) {
      let dashboardGraphs: DashboardGraph[] = [];
      let dashboardTables: DashboardTable[] = [];
      for (const dashboardItem of dashboardGroup.dashboard_items) {
        if (dashboardItem.type === 'capacity_table') {
          const table = await DashboardWrapper.getTable(dashboardItem, request);
          if (table) {
            dashboardTables.push(table);
          }
        } else if (dashboardItem.type === 'alerting_table') {
          const table = await DashboardWrapper.getAlertTable(dashboardItem, request);
          if (table) {
            dashboardTables.push(table);
          }
        } else if (dashboardItem.type === 'graph') {
          promises.push(
            DashboardWrapper.getGraph(dashboardItem, request, true, true).then((graph) => {
              if (graph) {
                dashboardGraphs.push({ ...graph as DashboardGraph, options: dashboardItem.options ?? undefined });
              }
            }).catch((e) => {
              console.warn(`[Dashboard] Failed to add graph to dashboard. Dashboard: ${dashboard.label} Dashboard Item ID: ${dashboardItem.dashboard_item_id}`);
              console.error(e);
            })
          );
        } else if (dashboardItem.type === 'custom_graph') {
          promises.push(
            DashboardWrapper.getCustomGraph(dashboardItem, request).then(([graph, perItem]) => {
              if (graph) {
                dashboardGraphs.push({ ...graph as DashboardGraph, options: dashboardItem.options ?? (perItem ? {} : undefined) });
              }
            }).catch((e) => {
              console.warn(`[Dashboard] Failed to add custom graph to dashboard. Dashboard: ${dashboard.label} Dashboard Item ID: ${dashboardItem.dashboard_item_id}`);
              console.error(e);
            })
          );
        }
      }
      dashboardGroups.push({
        label: dashboardGroup.label,
        width: dashboardGroup.width,
        height: dashboardGroup.height,
        graphs: dashboardGraphs,
        tables: dashboardTables,
        x: dashboardGroup.x,
        y: dashboardGroup.y,
        dashboard_group_id: dashboardGroup.dashboard_group_id,
      });
    }

    // wait for all graph promises to finish before returning the response
    await Promise.all(promises);

    let tabs: Tab[] = [];

    const dashboardBox: DashboardBox = {
      type: BOX_TYPE.DashboardBox,
      groups: dashboardGroups,
      width: dashboard.width
    };

    tabs.push({
      title: dashboard.label,
      content: [dashboardBox],
    });

    const page = new Page(dashboard.label, tabs);

    return {
      statusCode: HttpStatus.OK,
      data: page,
    };
  }

  @Get('v1/is-allowed')
  async isAllowed(
    @Req() request: Request,
    @Query('dashboard_id') dashboard_id?: string,
    @Query('dashboard_group_id') dashboard_group_id?: string,
    @Query('dashboard_item_id') dashboard_item_id?: string
  ) {
    const user = await User.getUserByRequest(request, true);

    const ret = {
      dashboard_id: undefined, // true/false
      dashboard_group_id: undefined, // true/false
      dashboard_item_id: undefined, // true/false
    };

    if (dashboard_id !== undefined) {
      ret.dashboard_id = await this.dashboardService.checkDashboardOwner(dashboard_id, user.user_id);
    }

    if (dashboard_group_id !== undefined) {
      ret.dashboard_group_id = await this.dashboardService.checkDashboardGroupOwner(dashboard_group_id, user.user_id);
    }

    if (dashboard_item_id !== undefined) {
      const item = await this.dashboardService.getDashboardItem(dashboard_item_id, true);
      ret.dashboard_item_id = await this.dashboardService.checkDashboardGroupOwner(item.dashboard_group_id, user.user_id);
    }

    return {
      ...ret,
      statusCode: HttpStatus.OK,
    };
  }
}
