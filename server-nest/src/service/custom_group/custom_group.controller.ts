import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpException,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IMetric, MetricsResponseDTO, PropsResponseDTO } from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import {
  CreateCustomGroupDTO,
  CreateCustomGroupFolder, CustomGroupFavoriteResponseDTO, CustomGroupFolderResponseDTO,
  CustomGroupFoldersResponseDTO,
  CustomGroupItem,
  CustomGroupItemDTO,
  CustomGroupItemGroup,
  CustomGroupResponseDTO,
  CustomGroupSearchDTO,
  CustomGroupsResponseDTO,
  GroupCustomGroupFolder,
  GroupCustomGroupFolderTree,
  GroupCustomGroupFoldersDTO,
  GroupCustomGroupFoldersTreeDTO,
  UpdateCustomGroupDTO
} from '@dto/customGroup.dto';
import { MenuItem, MenuResponseDTO } from '@dto/menuResponse.dto';
import { FourGraphBox, HtmlTextBox, Metric, Page, PageResponseDTO, Tab, TextBox } from '@dto/pageResponse.dto';
import { License } from '@xormon/config/License';
import { XormonException } from '@xormon/exception/xormon.exception';
import { ArchitectureService } from '@xormon/service/architecture/architecture.service';
import { Request } from 'express';
import { MetricTypeKey, ObjectItemToArchItem, addRootParent } from '../metrics/Definitions';
import { ILastMetricItem, MetricsWrapper } from '../metrics/MetricsWrapper';
import { User } from '../users/User';
import { CustomGroupDefinition, CustomGroupWrapper } from './CustomGroupWrapper';
import { CustomGroupService } from './custom_group.service';
import { getStorageCustomGroupMetrics } from '../menu/menu/Stor';
import { ClassKey } from '@const/class.constants';
import { getLinuxCustomGroupMetrics, getLinuxCustomGroupSubsystems, getLinuxMappedChildren, getLinuxMapping, getLinuxServers } from '../menu/menu/Linux';
import { Heatmap, HeatmapLan, HeatmapSan, HeatmapStorage } from '../menu/menu/Heatmap';
import { BOX_TYPE } from '@const/pageResponse.constants';
import { ItemGroupWrapper } from './ItemGroupWrapper';
import { UserModifyGuard } from '@xormon/guard/userModify.guard';
import { Audit } from '@xormon/service/configuration/Audit';
import { auditEventId } from '@entity/auditEvent.entity';
import { CustomGroupFolder } from '@entity/customGroupFolder.entity';

@ApiTags('Custom Group')
@ApiBearerAuth()
@Controller('api/custom_group')
export class CustomGroupController {
  private static readonly THROUGHPUT_METRIC_TYPES: string[] = [
    MetricTypeKey.THROUGHPUT,
    MetricTypeKey.THROUGHPUT_TOTAL,
    MetricTypeKey.THROUGHPUT_LAN,
    MetricTypeKey.DATA,
  ];

  constructor(private readonly customGroupService: CustomGroupService,
    private readonly architectureService: ArchitectureService) { }

  /** regex preview */
  // @Post('v1/preview')
  // async preview(@Body() regex: RegexPreviewDTO): Promise<CustomGroupItemDTO> {
  //   let itemsWithName: CustomGroupItem[] = [];
  //   const items = await this.customGroupService.regex(regex.hw_type, regex.subsystem, regex.regex);
  //   if (items.length === 0) {
  //     return {
  //       statusCode: HttpStatus.OK,
  //       data: [],
  //     };
  //   }

  //   const parents = await this.customGroupService.findParents(
  //     items.map((obj) => {
  //       return obj.item_id;
  //     })
  //   );
  //   for (const item of items) {
  //     itemsWithName.push({
  //       item_id: item.item_id,
  //       label: item.label,
  //       parents: parents[item.item_id] ? parents[item.item_id] : [],
  //     });
  //   }

  //   return {
  //     statusCode: HttpStatus.OK,
  //     data: itemsWithName,
  //   };
  // }

  /** item search */
  @Get('v1/search')
  async search(
    @Query('hw_type') hw_type?: string,
    @Query('subsystem') subsystem?: string,
    @Query('search') search?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number
  ): Promise<CustomGroupSearchDTO> {
    limit = limit ? limit : 10;
    let itemsWithName: CustomGroupItem[] = [];
    let items = await this.customGroupService.search({ hwType: hw_type, subsystem: subsystem, search: search, page: page });

    const metadata = {
      start: page ? page * limit : 0,
      end: page ? (page * limit + limit - 1 >= items.length ? items.length : page * limit + limit - 1) : limit - 1,
      max: items.length - 1,
      page: page ? +page : 0,
    };

    if (metadata.start > metadata.max) {
      return {
        statusCode: HttpStatus.OK,
        data: {
          metadata: {
            start: metadata.start,
            end: metadata.end,
            max: metadata.max,
            page: metadata.page,
            info: 'the page number has a higher start index than the max index',
          },
          items: [],
        },
      };
    }

    if (items.length >= 1) {
      items = items.slice(metadata.start, metadata.end + 1);

      const parents = await this.customGroupService.findParents(
        items.map((obj) => {
          return obj.item_id;
        })
      );

      for (const item of items) {
        itemsWithName.push({
          item_id: item.item_id,
          label: item.label,
          parents: parents[item.item_id] ? parents[item.item_id] : [],
        });
      }
    }

    return {
      statusCode: HttpStatus.OK,
      data: {
        metadata: metadata,
        items: itemsWithName,
      },
    };
  }

  /** return all user custom group folders */
  @Get('v1/folders')
  async getFolders(@Req() request: Request): Promise<CustomGroupFoldersResponseDTO> {
    const user = await User.getUserByRequest(request);

    const folders = await this.customGroupService.getFoldersTree(user.user_id);

    return {
      statusCode: HttpStatus.OK,
      data: folders,
    };
  }

  /** return all group custom group folders */
  @Get('v1/folders/groups')
  async getGrouoFolders(@Req() request: Request): Promise<GroupCustomGroupFoldersTreeDTO> {
    const user = await User.getUserByRequest(request, true);
    let tree: GroupCustomGroupFolderTree[] = [];

    for (const group of user.groups) {
      tree.push({
        label: group.name,
        group_id: group.group_id,
        children: await this.customGroupService.getFoldersTree(undefined, [group.group_id])
      });
    }

    return {
      statusCode: HttpStatus.OK,
      data: tree,
    };
  }

  /** return all custom group folders */
  // @Get('v1/folders')
  // async getFolders(): Promise<CustomGroupFoldersResponseDTO> {
  //   let foldersWithPath: CustomGroupFolder[] = [];

  //   const folders = await this.customGroupService.getAllFolders();

  //   console.log(folders);

  //   for (const folder of folders) {
  //     foldersWithPath.push({
  //       label: folder.label,
  //       custom_group_folder_id: folder.custom_group_folder_id,
  //       path: folder.path
  //     });
  //   }
  //   return {
  //     statusCode: HttpStatus.OK,
  //     data: foldersWithPath,
  //   };
  // }

  /** save custom group folder  */
  @Post('v1/folders')
  @UseGuards(UserModifyGuard)
  async saveFolder(@Req() request: Request, @Body() custom_group_folder: CreateCustomGroupFolder): Promise<CustomGroupFolderResponseDTO> {
    const user = await User.getUserByRequest(request);

    const saved = await this.customGroupService.saveFolder(custom_group_folder, user.user_id);

    if (saved) {
      return {
        statusCode: HttpStatus.OK,
        data: {
          custom_group_folder_id: saved.custom_group_folder_id,
          label: saved.label,
        },
      };
    } else {
      throw new XormonException("Custom group folder not saved", HttpStatus.BAD_REQUEST);
    }
  }

  /** return custom group folder */
  @Get('v1/folders/:custom_group_folder_id')
  async getFolder(@Req() request: Request, @Param('custom_group_folder_id') custom_group_folder_id: string): Promise<CustomGroupFolderResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (!(await this.customGroupService.checkCustomGroupFolderOwner(custom_group_folder_id, user.user_id, user.groups.map(g => g.group_id)))) {
      throw new ForbiddenException();
    }

    const folder = await this.customGroupService.getFolder(custom_group_folder_id);

    if (folder) {
      return {
        statusCode: HttpStatus.OK,
        data: {
          custom_group_folder_id: folder.custom_group_folder_id,
          label: folder.label,
          path: folder.parent ? this.customGroupService.getFolderParentPath(folder).split('/').reverse().join('/') : '/',
        },
      };
    } else {
      throw new XormonException("Custom group folder not found ", HttpStatus.BAD_REQUEST);
    }
  }

  /** update custom group folder */
  @Put('v1/folders/:custom_group_folder_id')
  @UseGuards(UserModifyGuard)
  async updateFolder(
    @Req() request: Request,
    @Param('custom_group_folder_id') custom_group_folder_id: string,
    @Body() custom_group_folder: CreateCustomGroupFolder
  ): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (!(await this.customGroupService.checkCustomGroupFolderOwner(custom_group_folder_id, user.user_id, user.groups.map(g => g.group_id)))) {
      throw new ForbiddenException();
    }

    const update = await this.customGroupService.updateCustomGroupFolder(custom_group_folder_id, custom_group_folder);

    if (update) {
      return {
        statusCode: HttpStatus.OK,
        message: 'custom group folder updated successfully',
      };
    } else {
      throw new XormonException("Custom group folder update failed", HttpStatus.BAD_REQUEST);
    }
  }

  /** delete custom group folder */
  @Delete('v1/folders/:custom_group_folder_id')
  @UseGuards(UserModifyGuard)
  async deleteFolder(@Req() request: Request, @Param('custom_group_folder_id') custom_group_folder_id: string): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (!(await this.customGroupService.checkCustomGroupFolderOwner(custom_group_folder_id, user.user_id, user.groups.map(g => g.group_id)))) {
      throw new ForbiddenException();
    }

    const deleted = await this.customGroupService.deleteFolder(custom_group_folder_id);

    if (deleted) {
      return {
        statusCode: HttpStatus.OK,
        message: 'custom group folder deleted successfully',
      };
    } else {
      throw new XormonException("Custom group deletion failed", HttpStatus.BAD_REQUEST);
    }
  }

  /** return all custom groups */
  @Get('v1/custom_groups')
  async getCustomGroups(@Req() request: Request): Promise<CustomGroupsResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    const allCustomGroups = await this.customGroupService.getAllCustomGroups(user.user_id, user.groups.map(g => g.group_id));

    const customGroups = allCustomGroups.map((cg) => {
      delete cg.custom_group_folder;
      return {
        custom_group_folder_id: cg.custom_group_folder_id ? cg.custom_group_folder_id : null,
        ...cg,
        groups: ItemGroupWrapper.formatItemGroups<CustomGroupItemGroup>(cg.groups)
      };
    });

    return {
      statusCode: HttpStatus.OK,
      data: customGroups.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' })),
    };
  }

  /** save custom group */
  @Post('v1/custom_groups')
  @UseGuards(UserModifyGuard)
  async saveCustomGroups(@Req() request: Request, @Body() custom_group: CreateCustomGroupDTO): Promise<CustomGroupResponseDTO> {

    if (await CustomGroupWrapper.hasItemStructureAnyItems(custom_group) === false) {
      throw new XormonException("cannot save custom groups without items", HttpStatus.UNPROCESSABLE_ENTITY); // 422 code
    }

    const user = await User.getUserByRequest(request);
    const saved = await this.customGroupService.saveCustomGroup(custom_group, user.user_id);
    if (saved) {

      // data with relations
      const cg = await this.customGroupService.getCustomGroup(saved.custom_group_id);

      // audit
      Audit.log(request, auditEventId.CUSTOM_GROUP_ADD, saved.label, user.user_id);

      return {
        statusCode: HttpStatus.CREATED,
        message: 'custom group saved successfully',
        data: {
          ...saved,
          groups: ItemGroupWrapper.formatItemGroups<CustomGroupItemGroup>(cg.groups)
        },
      };
    } else {
      throw new XormonException("Custom group save failed", HttpStatus.BAD_REQUEST);
    }
  }

  /** get custom group */
  @Get('v1/custom_groups/:custom_group_id')
  async getCustomGroup(@Req() request: Request, @Param('custom_group_id') custom_group_id: string): Promise<CustomGroupResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (!this.customGroupService.checkCustomGroupOwner(custom_group_id, user.user_id, user.groups.map(g => g.group_id))) {
      throw new ForbiddenException();
    }

    const customGroup = await this.customGroupService.getCustomGroup(custom_group_id);

    if (customGroup) {
      return {
        statusCode: HttpStatus.OK,
        data: {
          custom_group_folder_id: customGroup.custom_group_folder_id,
          ...customGroup,
          groups: ItemGroupWrapper.formatItemGroups<CustomGroupItemGroup>(customGroup.groups)
        },
      };
    }
    else {
      throw new XormonException("Custom group not found", HttpStatus.BAD_REQUEST);
    }
  }

  /** update custom groups */
  @Put('v1/custom_groups/:custom_group_id')
  @UseGuards(UserModifyGuard)
  async updateCustomGroups(
    @Req() request: Request,
    @Param('custom_group_id') custom_group_id: string,
    @Body() custom_group: UpdateCustomGroupDTO
  ): Promise<BasicResponseDTO> {
    if (await CustomGroupWrapper.hasItemStructureAnyItems(custom_group) === false) {
      throw new XormonException("cannot update custom groups without items", HttpStatus.UNPROCESSABLE_ENTITY); // 422 code
    }

    const user = await User.getUserByRequest(request, true);

    if (!this.customGroupService.checkCustomGroupOwner(custom_group_id, user.user_id, user.groups.map(g => g.group_id))) {
      throw new ForbiddenException();
    }

    const updated = await this.customGroupService.updateCustomGroup(custom_group_id, custom_group, user.user_id);
    if (updated) {
      // audit
      const cg = await this.customGroupService.getCustomGroup(custom_group_id);
      Audit.log(request, auditEventId.CUSTOM_GROUP_EDIT, cg.label, user.user_id);

      return {
        statusCode: HttpStatus.OK,
        message: 'custom group updated successfully',
      };
    } else {
      throw new XormonException("Custom group update failed", HttpStatus.BAD_REQUEST);
    }
  }

  /** delete custom groups */
  @Delete('v1/custom_groups/:custom_group_id')
  @UseGuards(UserModifyGuard)
  async deleteCustomGroups(@Req() request: Request, @Param('custom_group_id') custom_group_id: string): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (!this.customGroupService.checkCustomGroupOwner(custom_group_id, user.user_id, user.groups.map(g => g.group_id))) {
      throw new ForbiddenException();
    }

    const cg = await this.customGroupService.getCustomGroup(custom_group_id);
    const deleted = await this.customGroupService.deleteCustomGroup(custom_group_id);
    if (deleted) {
      Audit.log(request, auditEventId.CUSTOM_GROUP_DELETE, cg.label, user.user_id);

      return {
        statusCode: HttpStatus.OK,
        message: 'custom group deleted successfully',
      };
    } else {
      throw new XormonException("Custom group deletion failed", HttpStatus.BAD_REQUEST);
    }
  }

  /**
   * Returns cg metrics
   * @param custom_group_id id of custom group
   * @returns cg metrics
   */
  @Get('v1/custom_groups/:custom_group_id/metrics')
  async getCustomGroupMetrics(@Req() request: Request, @Param('custom_group_id') custom_group_id: string): Promise<MetricsResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (!this.customGroupService.checkCustomGroupOwner(custom_group_id, user.user_id, user.groups.map(g => g.group_id))) {
      throw new ForbiddenException();
    }

    const customGroup = await this.customGroupService.getCustomGroup(custom_group_id);
    if (!customGroup) {
      throw new XormonException("Custom group not found", HttpStatus.BAD_REQUEST);
    }

    const metrics = await CustomGroupWrapper.getMetrics(custom_group_id);
    return {
      statusCode: HttpStatus.OK,
      data: metrics.map(metric => {
        return {
          metric: metric.metric,
          label: metric.longLabel
            ? metric.longLabel
            : metric.label
              ? metric.label
              : metric.metric,
          unit: metric.unit,
          defaultPrefix: metric.defaultPrefix,
          defaultPrecision: metric.defaultPrecision,
          shortcut: metric.shortcut
        };
      }),
    };
  }


  /**
 * Returns cg properties
 * @param custom_group_id id of custom group
 * @returns cg properties
 */
  @Get('v1/custom_groups/:custom_group_id/properties')
  async getCustomGroupProperties(@Req() request: Request, @Param('custom_group_id') custom_group_id: string): Promise<PropsResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (!this.customGroupService.checkCustomGroupOwner(custom_group_id, user.user_id, user.groups.map(g => g.group_id))) {
      throw new ForbiddenException();
    }

    const customGroup = await this.customGroupService.getCustomGroup(custom_group_id);
    if (!customGroup) {
      throw new XormonException("Custom group not found", HttpStatus.BAD_REQUEST);
    }

    const properties = await CustomGroupWrapper.getPropertiesByData(customGroup);
    return {
      statusCode: HttpStatus.OK,
      data: properties
    };
  }

  /** return custom group items */
  @Get('v1/custom_groups/:custom_group_id/items')
  async getCustomGroupItems(@Req() request: Request, @Param('custom_group_id') custom_group_id: string, @Query('withParents') withParents?: boolean,): Promise<CustomGroupItemDTO> {
    const user = await User.getUserByRequest(request, true);

    if (!this.customGroupService.checkCustomGroupOwner(custom_group_id, user.user_id, user.groups.map(g => g.group_id))) {
      throw new ForbiddenException();
    }

    let items: CustomGroupItem[] = await CustomGroupWrapper.getItems(custom_group_id);
    if (withParents) {
      const itemsWithParents = addRootParent(
        ObjectItemToArchItem(
          await this.architectureService.getItemsByIds(items.map(item => item.item_id), true)
        )
      );
      items = itemsWithParents.map(itemWithParents => {
        return {
          item_id: itemWithParents.item_id,
          label: itemWithParents.label,
          parents: [
            itemWithParents.root_parent
          ]
        };
      });
    }

    return {
      statusCode: HttpStatus.OK,
      data: items,
    };
  }

  @Get('v1/custom_groups/:custom_group_id/favorite')
  async getCustomGroupFavorite(@Req() request: Request, @Param('custom_group_id') custom_group_id: string): Promise<CustomGroupFavoriteResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (!this.customGroupService.checkCustomGroupOwner(custom_group_id, user.user_id, user.groups.map(g => g.group_id))) {
      throw new ForbiddenException();
    }

    return {
      statusCode: HttpStatus.OK,
      data: {
        favorite: await this.customGroupService.checkFavoriteCustomGroup(custom_group_id, user.user_id)
      },
    };
  }

  @Put('v1/custom_groups/:custom_group_id/favorite')
  async setCustomGroupFavorite(@Req() request: Request, @Param('custom_group_id') custom_group_id: string): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (!this.customGroupService.checkCustomGroupOwner(custom_group_id, user.user_id, user.groups.map(g => g.group_id))) {
      throw new ForbiddenException();
    }

    if (await this.customGroupService.setFavoriteCustomGroup(custom_group_id, user.user_id)) {
      return {
        statusCode: HttpStatus.OK,
        message: 'Successfully set',
      };
    } else {
      throw new XormonException("Favorite status was not set", HttpStatus.BAD_REQUEST);
    }
  }

  @Delete('v1/custom_groups/:custom_group_id/favorite')
  async deleteCustomGroupFavorite(@Req() request: Request, @Param('custom_group_id') custom_group_id: string): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (!this.customGroupService.checkCustomGroupOwner(custom_group_id, user.user_id, user.groups.map(g => g.group_id))) {
      throw new ForbiddenException();
    }

    if (await this.customGroupService.deleteFavoriteCustomGroup(custom_group_id, user.user_id)) {
      return {
        statusCode: HttpStatus.OK,
        message: 'Successfully deleted',
      };
    } else {
      throw new XormonException("Favorite status was not deleted", HttpStatus.BAD_REQUEST);
    }
  }



  @Get('v1/menu')
  async getCustomGroupsMenu(@Req() request: Request): Promise<MenuResponseDTO> {
    const user = await User.getUserByRequest(request);

    let items: MenuItem[] = [];
    const customGroups = await this.customGroupService.getCustomGroups(null, user.user_id);
    customGroups.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    for (const customGroup of customGroups) {
      items.push({
        isLeaf: true,
        itemId: customGroup.custom_group_id,
        pageType: 'custom_group',
        url: '/api/custom_group/v1/menu/item/' + customGroup.custom_group_id,
        title: customGroup.label,
      });
    }
    const customGroupFolders = await this.customGroupService.getRootFolders(user.user_id);
    customGroupFolders.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    for (const customGroupFolder of customGroupFolders) {
      items.push({
        isLeaf: false,
        itemId: customGroupFolder.custom_group_folder_id,
        pageType: 'custom_group_folder',
        url: '/api/custom_group/v1/menu/folder/' + customGroupFolder.custom_group_folder_id,
        title: customGroupFolder.label,
      });
    }

    return {
      statusCode: HttpStatus.OK,
      data: items,
    };
  }

  @Get('v1/menu/groups')
  async getGroupsMenu(@Req() request: Request): Promise<GroupCustomGroupFoldersDTO> {
    const user = await User.getUserByRequest(request, true);
    let groupCustomGroupFolders: GroupCustomGroupFolder[] = [];

    const customGroups = await this.customGroupService.getCustomGroups(null, undefined, user.groups.map(g => g.group_id));
    customGroups.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    const customGroupFolders = await this.customGroupService.getRootFolders(undefined, user.groups.map(g => g.group_id));
    customGroupFolders.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (const group of user.groups) {
      groupCustomGroupFolders.push({
        group_id: group.group_id,
        title: group.name,
        children: customGroups.filter(cg => cg.group_id === group.group_id).map(customGroup => {
          return {
            isLeaf: true,
            itemId: customGroup.custom_group_id,
            pageType: 'custom_group',
            url: '/api/custom_group/v1/menu/item/' + customGroup.custom_group_id,
            title: customGroup.label,
          } as MenuItem;
        }).concat(customGroupFolders.filter(cgF => cgF.group_id === group.group_id).map(customGroupFolder => {
          return {
            isLeaf: false,
            itemId: customGroupFolder.custom_group_folder_id,
            pageType: 'custom_group_folder',
            url: '/api/custom_group/v1/menu/folder/' + customGroupFolder.custom_group_folder_id,
            title: customGroupFolder.label,
          } as MenuItem;
        }))
      });
    }

    return {
      statusCode: HttpStatus.OK,
      data: groupCustomGroupFolders,
    };
  }

  @Get('v1/menu/item/:custom_group_id')
  async getCustomGroupMenu(@Req() request: Request, @Param('custom_group_id') custom_group_id: string): Promise<PageResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (!this.customGroupService.checkCustomGroupOwner(custom_group_id, user.user_id, user.groups.map(g => g.group_id))) {
      throw new ForbiddenException();
    }

    const customGroup = await this.customGroupService.getCustomGroup(custom_group_id);
    if (!customGroup) {
      throw new NotFoundException();
    }

    let tabs: Tab[] = [];

    // load cg items & metrics
    let items = await CustomGroupWrapper.getItems(custom_group_id, customGroup.class == ClassKey.VIRTUALIZATION && !customGroup.hw_type, request);

    let metrics: IMetric[] = await CustomGroupWrapper.getMetrics(custom_group_id, true, request);
    if (customGroup.class == ClassKey.STORAGE && ['pool', 'volume', 'host', 'node', 'device'].includes(customGroup.subsystem)) {
      const storageCustomGroupMetrics = getStorageCustomGroupMetrics();
      metrics = storageCustomGroupMetrics.filter(metric => metrics.find(cgMetric => cgMetric.metric === metric.metric));
    } else if (customGroup.hw_type === 'linux') {
      // exclude power agent metrics
      metrics = metrics.filter(m => !['cpu_physical', 'phys_processors', 'cpu_stolen', 'read_iops', 'write_iops', 'read_data', 'write_data', 'read_latency', 'write_latency'].includes(m.metric));
    }

    const customGroupInfo = await CustomGroupWrapper.getInfoAndParent(customGroup);

    let isFree: boolean = true;
    let licensedTechnologies: string[] = undefined;
    if (customGroupInfo.isClassDefined && customGroup.class == 'virtualization') {
      // virtualization cross-platform
      licensedTechnologies = await License.getTechnologies();
    } else {
      isFree = customGroupInfo.isClassDefined
        ? !(await License.checkTechnology(customGroup.class))
        : !(await License.checkTechnology(customGroup.hw_type));
    }

    let lastValues: ILastMetricItem;
    if (isFree) {
      const metricsWrapper = new MetricsWrapper(metrics.map(m => m.metric), items.map(i => i.item_id));
      lastValues = await metricsWrapper.getLastDailyValuesFromTable();
    }

    // gen tabs - overrideInterval will be auto-detected in genTab based on hwType and subsystem
    tabs = await Promise.all(metrics.map(metric =>
      CustomGroupWrapper.genTab(
        items,
        metric,
        customGroupInfo.parentType,
        customGroupInfo.subsystemLabel,
        isFree,
        undefined,
        lastValues,
        licensedTechnologies,
        undefined, // let genTab auto-detect overrideInterval
        customGroup.hw_type,
        customGroup.subsystem
      )
    ));

    // add custom tabs
    tabs = await CustomGroupWrapper.addCustomTabs(tabs, items, customGroup.subsystem, customGroup.hw_type, customGroup.class);

    // add agent tabs, if a mapping exists
    if (customGroup.class == ClassKey.VIRTUALIZATION && customGroup.hw_type === 'power') {
      const linuxMapping = await getLinuxMapping();
      const mappedIds = linuxMapping.map(item => item.item_id);
      const itemsWithAgent = items.filter(item => mappedIds.includes(item.item_id));
      const itemsWithAgentIds = itemsWithAgent.map(item => item.item_id);

      if (itemsWithAgent.length > 0) {
        const agentIds = linuxMapping.filter(linuxVm => itemsWithAgentIds.includes(linuxVm.item_id)).map(mapping => mapping.agent_id);
        const metrics = getLinuxCustomGroupMetrics();
        for (const subsystem of getLinuxCustomGroupSubsystems()) {
          const subsystemItems = subsystem.subsystem === 'server'
            ? await getLinuxServers(agentIds)
            : await getLinuxMappedChildren(agentIds, subsystem.subsystem);
          const subsystemMetrics = metrics[subsystem.subsystem];
          const subsystemTabs = await Promise.all(subsystemMetrics.map(subsystemMetric =>
            CustomGroupWrapper.genTab(subsystemItems, subsystemMetric as IMetric, subsystem.subsystem !== 'server' ? {
              label: customGroupInfo.subsystemLabel,
              subsystem: 'server'
            } : undefined, subsystem.subsystem !== 'server' ? subsystem.label : customGroupInfo.subsystemLabel, isFree)
          ));
          tabs.push(...subsystemTabs);
        }
      }
    }

    // heatmap check
    const heatmapTab = await CustomGroupWrapper.genHeatmapTab(customGroup, items, request);
    if (heatmapTab) {
      tabs.push(heatmapTab);
    }

    const page = new Page(customGroup.label, tabs);

    return {
      statusCode: HttpStatus.OK,
      data: page,
    };
  }

  @Get('v1/menu/item/:custom_group_id/dashboard')
  async getCustomGroupDashboard(@Req() request: Request, @Param('custom_group_id') custom_group_id: string): Promise<PageResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (!this.customGroupService.checkCustomGroupOwner(custom_group_id, user.user_id, user.groups.map(g => g.group_id))) {
      throw new ForbiddenException();
    }

    const customGroup = await this.customGroupService.getCustomGroup(custom_group_id);
    if (!customGroup) {
      throw new NotFoundException();
    }

    // load cg items & metrics
    let items = await CustomGroupWrapper.getItems(custom_group_id, customGroup.class == ClassKey.VIRTUALIZATION && !customGroup.hw_type);

    let tabs: Tab[] = [];
    const heatmapTab = await CustomGroupWrapper.genHeatmapTab(customGroup, items, request);
    if (heatmapTab) {
      tabs = heatmapTab.subTabs;
    } else {
      tabs.push({
        title: 'Heatmap',
        content: [{
          type: BOX_TYPE.TextBox,
          text: "No heatmap found"
        } as TextBox],
      });
    }

    const page = new Page(customGroup.label, tabs);

    return {
      statusCode: HttpStatus.OK,
      data: page,
    };
  }

  @Get('v1/menu/folder/:custom_group_folder_id')
  async getCustomGroupFolderMenu(@Req() request: Request, @Param('custom_group_folder_id') custom_group_folder_id: string): Promise<MenuResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (!(await this.customGroupService.checkCustomGroupFolderOwner(custom_group_folder_id, user.user_id, user.groups.map(g => g.group_id)))) {
      throw new ForbiddenException();
    }

    let items: MenuItem[] = [];
    const folder = await this.customGroupService.getFolder(custom_group_folder_id);
    const customGroups = await this.customGroupService.getCustomGroups(folder);

    if (customGroups.length >= 1) {
      items.push({
        isLeaf: true,
        isDefault: true,
        itemId: folder.custom_group_folder_id,
        pageType: 'custom_group',
        url: '/api/custom_group/v1/menu/folder/' + folder.custom_group_folder_id + '/total?custom_group_folder_id=' + folder.custom_group_folder_id,
        title: 'Totals',
      });
    }

    customGroups.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    for (const customGroup of customGroups) {
      items.push({
        isLeaf: true,
        itemId: customGroup.custom_group_id,
        pageType: 'custom_group',
        url: '/api/custom_group/v1/menu/item/' + customGroup.custom_group_id,
        title: customGroup.label,
      });
    }
    const customGroupFolders = await this.customGroupService.getFolders(folder);
    customGroupFolders.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    for (const customGroupFolder of customGroupFolders) {
      items.push({
        isLeaf: false,
        itemId: customGroupFolder.custom_group_folder_id,
        pageType: 'custom_group_folder',
        url: '/api/custom_group/v1/menu/folder/' + customGroupFolder.custom_group_folder_id,
        title: customGroupFolder.label,
      });
    }

    return {
      statusCode: HttpStatus.OK,
      data: items,
    };
  }

  @Get('v1/menu/folder/:custom_group_folder_id/total')
  async getCustomGroupFolderTotal(@Req() request: Request, @Param('custom_group_folder_id') custom_group_folder_id: string): Promise<PageResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (!(await this.customGroupService.checkCustomGroupFolderOwner(custom_group_folder_id, user.user_id, user.groups.map(g => g.group_id)))) {
      throw new ForbiddenException();
    }

    const folder = await this.customGroupService.getFolder(custom_group_folder_id);
    if (!folder) {
      throw new NotFoundException();
    }

    const customGroups = await this.customGroupService.getCustomGroups(folder);

    const definitions = await CustomGroupWrapper.getFolderDefinitions(customGroups, request);

    const distinctSubsystems = new Set(definitions.map(d => d.subsystem)).size;

    let tabs: Tab[] = [];
    for (const definition of definitions) {
      const prefixLabel = definition.hwTypeLabel ?? definition.classLabel;
      const title = distinctSubsystems > 1 && prefixLabel
        ? `${prefixLabel} - ${definition.subsystemLabel}`
        : definition.subsystemLabel;

      const subTabs = await this.genFolderDefinitionTabs(definition, request);
      if (subTabs.length === 0) {
        continue;
      }

      tabs.push({
        title: title,
        content: [],
        subTabs: subTabs,
      });
    }

    tabs.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }));

    if (tabs.length === 0) {
      tabs.push({
        title: 'Total',
        content: [{
          type: BOX_TYPE.TextBox,
          text: 'No custom groups in this folder',
        } as TextBox],
      });
    }

    const page = new Page(folder.label, tabs);

    return {
      statusCode: HttpStatus.OK,
      data: page,
    };
  }

  private async genFolderDefinitionTabs(definition: CustomGroupDefinition, request: Request): Promise<Tab[]> {
    let metrics: IMetric[] = [];
    const seenMetrics = new Set<string>();
    for (const customGroup of definition.customGroups) {
      const cgMetrics: IMetric[] = await CustomGroupWrapper.getMetrics(customGroup.custom_group_id, true, request);
      for (const metric of cgMetrics) {
        if (!seenMetrics.has(metric.metric)) {
          seenMetrics.add(metric.metric);
          metrics.push(metric);
        }
      }
    }

    metrics = metrics.filter(m => MetricsWrapper.isStacked(m));

    metrics = metrics.filter(m => !CustomGroupController.THROUGHPUT_METRIC_TYPES.includes(m.metricType));

    if (definition.class == ClassKey.STORAGE && ['pool', 'volume', 'host', 'node', 'device'].includes(definition.subsystem)) {
      const storageCustomGroupMetrics = getStorageCustomGroupMetrics();
      metrics = storageCustomGroupMetrics.filter(metric => metrics.find(cgMetric => cgMetric.metric === metric.metric));
    } else if (definition.hw_type === 'linux') {
      // exclude power agent metrics
      metrics = metrics.filter(m => !['cpu_physical', 'phys_processors', 'cpu_stolen', 'read_iops', 'write_iops', 'read_data', 'write_data', 'read_latency', 'write_latency'].includes(m.metric));
    }

    if (metrics.length === 0) {
      return [];
    }

    let tabs: Tab[] = metrics.map(metric => CustomGroupWrapper.genAggregatedDefinitionTab(definition, metric));

    tabs = await CustomGroupWrapper.addCustomTabs(tabs, definition.items, definition.subsystem, definition.hw_type, definition.class);

    return tabs;
  }

  /** getPath */
  @Get('v1/menu/getpath/:custom_group_id')
  async getPath(
    @Req() request: Request,
    @Param('custom_group_id') custom_group_id: string,
    @Query('custom_group_folder_id') custom_group_folder_id?: string
  ): Promise<MenuResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    let customGroupFolder: CustomGroupFolder;
    if (custom_group_folder_id) {
      // folder Totals page: the :custom_group_id segment is the stripped "total"
      // marker, the real target is the folder from the query param
      if (!(await this.customGroupService.checkCustomGroupFolderOwner(custom_group_folder_id, user.user_id, user.groups.map(g => g.group_id)))) {
        throw new ForbiddenException();
      }
      customGroupFolder = await this.customGroupService.getFolder(custom_group_folder_id);
      if (!customGroupFolder) {
        throw new NotFoundException();
      }
    } else {
      if (!this.customGroupService.checkCustomGroupOwner(custom_group_id, user.user_id, user.groups.map(g => g.group_id))) {
        throw new ForbiddenException();
      }
      const customGroup = await this.customGroupService.getCustomGroup(custom_group_id);
      if (!customGroup.custom_group_folder_id) {
        return this.getCustomGroupsMenu(request);
      }
      customGroupFolder = await this.customGroupService.getFolder(customGroup.custom_group_folder_id);
    }

    let menuItems: MenuItem[] = [];
    const parentsIds = await this.customGroupService.getParentsIds(customGroupFolder);

    if (customGroupFolder.group_id) {
      const menu = (await this.getGroupsMenu(request)).data;
      const group = menu.find(m => m.group_id === customGroupFolder.group_id);
      const groupItems = group?.children;
      menuItems = [{ ...group, children: await this.findCustomGroup(request, groupItems, parentsIds) }];
    } else {
      menuItems = await this.findCustomGroup(request, (await this.getCustomGroupsMenu(request)).data, parentsIds);
    }

    return {
      statusCode: HttpStatus.OK,
      data: menuItems,
    };
  }

  async findCustomGroup(request: Request, menuItems: MenuItem[], parents: string[]): Promise<MenuItem[]> {
    for (const menuItem of menuItems) {
      if (menuItem.pageType === "custom_group_folder" && parents.includes(menuItem.itemId)) {
        menuItem.children = await this.findCustomGroup(request, (await this.getCustomGroupFolderMenu(request, menuItem.itemId)).data, parents);
      }
    }
    return menuItems;
  }

  @Get('v1/menu/dashboard')
  async getCustomGroupDashboardFolder(@Req() request: Request): Promise<MenuResponseDTO> {
    const user = await User.getUserByRequest(request);

    return {
      statusCode: HttpStatus.OK,
      data: await this.customGroupService.getCustomGroupDashboardFolder(user.user_id),
    };
  }
}
