import {
  Body,
  Controller,
  Delete,
  FileTypeValidator,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  ParseFilePipe,
  Post,
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
  UseGuards,
  ParseBoolPipe,
  DefaultValuePipe,
  ConsoleLogger,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiTags } from '@nestjs/swagger';
import {
  ArchitectureResponseDTO, ClassesResponseDTO, ClassificationResponseDto, GroupedMetrics, GroupedMetricsResponseDTO, HwTypeKeysResponseDTO, HwTypesResponseDTO, IHwTypeBase, IMetric, Item,
  ItemAliasesResponseDTO,
  ItemGroupMetricRequest,
  ItemGroupPreview,
  ItemIds,
  ItemsResponseDTO, ItemsSearchResponseDTO, Labels,
  LabelsResponseDTO, MetricsResponseDTO, RegexPreviewDTO, Subsystem,
  SubsystemsResponseDTO,
} from '@dto/architecture.dto';
import { ObjectItem } from '@entity/objectItem.entity';
import { ObjectItemToArchItem, addRootParent } from '../metrics/Definitions';
import { MetricsWrapper } from '../metrics/MetricsWrapper';
import { Architecture } from './Architecture';
import { ArchitectureService } from './architecture.service';

import { Alias } from '@dto/alias.dto';
import { ArchitectureInterceptor } from '@xormon/interceptor/architecture.interceptor';
import { UserModifyGuard } from '@xormon/guard/userModify.guard';
import { ItemGroupWrapper } from '../custom_group/ItemGroupWrapper';
import { ItemRegexWrapper } from './ItemRegexWrapper';
import { AliasService } from './alias.service';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { XormonException } from '@xormon/exception/xormon.exception';
import { FileInterceptor } from '@nestjs/platform-express';
import { getDataSource } from '@xormon/config/dataSource';
import { In } from 'typeorm';
import { getLinuxExcludedIds } from '../menu/menu/Linux';
import { User } from '../users/User';
import { Request } from 'express';
import { ACLCheck } from '../acl/ACLCheck';
import { DeviceGroupObjectItemsDTO } from '@dto/deviceGroupHwAlerting.dto';
import { ClassKey } from '@const/class.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { exclude } from '../configuration/Item';
import { AgentMappingInterceptor } from '@xormon/interceptor/agentMapping.interceptor';
import { MenuAccessInterceptor } from '@xormon/interceptor/menuAccess.interceptor';
import { Audit } from '@xormon/service/configuration/Audit';
import { auditEventId } from '@entity/auditEvent.entity';
import { request } from 'node:http';
import { AdminGuard } from '@xormon/guard/admin.guard';
import { DeviceManagerGuard } from '@xormon/guard/deviceManager.guard';

@ApiTags('Architecture')
@ApiBearerAuth()
@Controller('api/architecture')
export class ArchitectureController {
  constructor(
    private readonly architectureService: ArchitectureService,
    private readonly aliasService: AliasService
  ) { }

  /** return classes */
  @Get('v1/classes')
  @UseInterceptors(ArchitectureInterceptor)
  async getClasses(@Query('active') active?: boolean, @Query('skip_acl') skip_acl = false, @Query('type') type?: string): Promise<ClassesResponseDTO> {
    let classes = await this.architectureService.getClasses(type);

    if (active) {
      classes = classes.filter(c => c.active);
    }

    return {
      statusCode: HttpStatus.OK,
      data: Architecture.sortByLabel(classes),
    };
  }

  /** return hw_types in array */
  @Get('v1/hw_types')
  @UseInterceptors(ArchitectureInterceptor)
  async hw_types(
    @Query('active') active?: boolean,
    @Query('class') className?: string,
    @Query('type') type?: string,
    @Query('skip_acl') skip_acl = false,
    @Query('managed') managed = false, // for ArchitectureInterceptor
  ): Promise<HwTypesResponseDTO> {

    const hwTypes = className
      ? await this.architectureService.getHwTypes(active, className, undefined, type)
      : await this.architectureService.getHwTypes(active, undefined, undefined, type);

    return {
      statusCode: HttpStatus.OK,
      data: Architecture.sortByLabel(hwTypes.map(h => {
        return {
          hw_type: h.hw_type,
          label: h.label,
        };
      })),
    };
  }

  /** return subsystems  */
  @Get('v1/subsystems')
  @UseInterceptors(ArchitectureInterceptor)
  async getSubsystems(
    @Query('active') active: boolean = false,
    @Query('class') className?: string,
    @Query('hw_type') hwType?: string,
    @Query('type') type?: string,
    @Query('tool') tool?: string,
    @Query('skip_acl') skip_acl = false
  ): Promise<SubsystemsResponseDTO> {
    const subsystems = await this.architectureService.getSubsystems(active, className, hwType, type, tool);

    return {
      statusCode: HttpStatus.OK,
      data: Architecture.sortByLabel(subsystems),
    };
  }

  /** return subsystems in array */
  @Get('v1/hw_types/:hw_type/subsystems')
  @UseInterceptors(ArchitectureInterceptor)
  async subsystems(
    @Param('hw_type') hwType: string,
    @Query('active') active?: boolean,
    @Query('type') type?: string,
    @Query('tool') tool?: string,
    @Query('skip_acl') skip_acl = false // for ArchitectureInterceptor
  ): Promise<SubsystemsResponseDTO> {
    const subsystems = await this.architectureService.getSubsystems(active, undefined, hwType, type, tool);

    return {
      statusCode: HttpStatus.OK,
      data: Architecture.sortByLabel(subsystems),
    };
  }

  /** return items by hw_type and subsytem */
  /** DELETE THIS ENDPOINT
   * @deprecated use /items instead
   */
  @Get('v1/hw_types/:hw_type/subsystems/:subsystem/items')
  async itemsByHwTypeAndSubsystem(@Param('hw_type') hw_type: string, @Param('subsystem') subsystem: string): Promise<ItemsResponseDTO> {
    let itemsWithName: Item[] = [];
    let items = await this.architectureService.getByHwTypeAndSubsystem(hw_type, subsystem);
    for (const item of items) {
      const parents = this.getParentLabels(item, []);
      parents.sort((a, b) => a.subsystem > b.subsystem ? 1 : -1);
      itemsWithName.push({
        label: item.label,
        item_id: item.item_id,
        parents: parents
      });
    }

    return {
      statusCode: HttpStatus.OK,
      data: Architecture.sortByLabel(itemsWithName),
    };
  }

  private getParentLabels(item: ObjectItem, parentLabels: Item[]) {
    if (item.parents) {
      for (const parent of item.parents) {
        const parentObj = parent._parent;
        parentLabels.push({ item_id: parentObj.item_id, label: parentObj.label, hw_type: parentObj.hw_type, subsystem: parentObj.subsystem });
      }
    }
    return parentLabels;
  }

  /** return parents subsystems by hw_type and subsytem */
  @UseInterceptors(ArchitectureInterceptor)
  @Get('v1/classes/:class/subsystems/:subsystem/parents')
  async parentsByClassAndSubsystem(@Param('class') _class: string, @Param('subsystem') subsystem: string): Promise<SubsystemsResponseDTO> {
    if (_class === 'virtualization' && subsystem === 'vm') {
      return {
        statusCode: HttpStatus.OK,
        data: this.architectureService.getVirtCrossPlatformParents()
      }
    }

    return {
      statusCode: HttpStatus.OK,
      data: await this.architectureService.findParentSubsystems(subsystem, undefined, _class)
    };
  }

  /** return parents subsystems by hw_type and subsytem */
  @UseInterceptors(ArchitectureInterceptor)
  @Get('v1/hw_types/:hw_type/subsystems/:subsystem/parents')
  async parentsByHwTypeAndSubsystem(@Param('hw_type') hw_type: string, @Param('subsystem') subsystem: string): Promise<SubsystemsResponseDTO> {
    // cross platform virt.
    if (['virtualization', 'container'].includes(hw_type) && subsystem === 'vm') {
      return {
        statusCode: HttpStatus.OK,
        data: this.architectureService.getVirtCrossPlatformParents()
      }
    }

    let parents: Subsystem[] = [];
    let subsystems: string[] = [];
    let subsysItems: { [subsystem: string]: Item[] } = {};
    let items = await this.architectureService.getByHwTypeAndSubsystem(hw_type, subsystem);
    items.forEach(item => {
      item.parents.forEach(parent => {
        if (parent._parent) {
          if (!subsystems.includes(parent._parent.subsystem)) {
            subsystems.push(parent._parent.subsystem);
          }
          if (subsysItems[parent._parent.subsystem] && !subsysItems[parent._parent.subsystem].find(item => item.item_id === parent._parent.item_id)) {
            subsysItems[parent._parent.subsystem].push({
              item_id: parent._parent.item_id,
              label: parent._parent.label
            })
          } else {
            subsysItems[parent._parent.subsystem] = [{
              item_id: parent._parent.item_id,
              label: parent._parent.label
            }];
          }
        }
      })
    })

    const subsystemsDef = await this.architectureService.getSubsystems(false, undefined, hw_type);
    for (const subsystem of subsystemsDef) {
      if (subsystems.includes(subsystem.subsystem)) {
        parents.push({
          subsystem: subsystem.subsystem,
          hw_type: hw_type,
          label: subsystem.label,
          items: subsysItems[subsystem.subsystem] ? subsysItems[subsystem.subsystem] : []
        });
      }
    }

    // check if no device subsystem is defined, but it exists as the parent
    if (subsystems.includes("device") && parents.findIndex(p => p.subsystem === 'device') === -1) {
      parents.push({
        subsystem: 'device',
        label: 'Device',
        hw_type: hw_type
      })
    }

    return {
      statusCode: HttpStatus.OK,
      data: Architecture.sortByLabel(parents),
    };
  }

  /** return all items, in the case of multiple parents, separate them with a comma */
  @Get('v1/items')
  @UseInterceptors(ArchitectureInterceptor)
  async items(
    @Query('subsystem') subsystem?: string,
    @Query('hw_type') hw_type?: string,
    @Query('class') _class?: string,
    @Query('parents') parents?: string[],
    @Query('withParents') withParents?: boolean,
    @Query('withRootParent') withRootParent?: boolean,
    @Query('childSubsystem') childSubsystem?: string,
    @Query('strict_acl') strict_acl = true,
    @Query('without_mapping') withoutMapping = false,
    @Query('withDeleted') withDeleted: boolean = false
  ): Promise<ItemsResponseDTO> {
    let itemsWithName: Item[] = [];

    if (parents !== undefined) {
      if (!Array.isArray(parents)) {
        parents = (parents as string).split(",");
      }
    }

    let items = await this.architectureService.getItems({
      subsystem: subsystem,
      hw_type: hw_type,
      _class: _class,
      parents: parents,
      withParents: withParents || withRootParent,
      childSubsystem: childSubsystem,
      withDeleted: withDeleted
    });

    if (withoutMapping) {
      items = await this.architectureService.filterAgentMappings(items);
    }

    for (const item of items) {
      const itemParents: Item[] = [];
      if (item.parents && item.parents[0] && item.parents[0]._parent) {
        for (const itemParent of item.parents) {
          itemParents.push({
            label: itemParent._parent.label,
            item_id: itemParent._parent.item_id,
            subsystem: itemParent._parent.subsystem,
            hw_type: itemParent._parent.hw_type
          })
        }
      }

      itemsWithName.push({
        label: item.label,
        item_id: item.item_id,
        hw_type: item.hw_type,
        subsystem: item.subsystem,
        parents: itemParents.length >= 1 ? itemParents : undefined
      });

      if (withRootParent) {
        itemsWithName = addRootParent(itemsWithName);
        if (!withParents) {
          itemsWithName.forEach(i => delete i.parents)
        }
      }
    }

    return {
      statusCode: HttpStatus.OK,
      data: Architecture.sortByLabel(itemsWithName),
    };
  }

  /** search in items, in the case of multiple parents, separate them with a comma */
  @Get('v1/search')
  async search(
    @Query('subsystem') subsystem?: string,
    @Query('hw_type') hw_type?: string,
    @Query('class') _class?: string,
    @Query('parents') parents?: string[],
    @Query('search') search?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number
  ): Promise<ItemsSearchResponseDTO> {
    limit = limit ? limit : 10;

    if (parents !== undefined) {
      if (!Array.isArray(parents)) {
        parents = (parents as string).split(",");
      }
    }

    let itemsWithName: Item[] = [];
    let items = await this.architectureService.getItems({
      subsystem: subsystem,
      hw_type: hw_type,
      _class: _class,
      parents: parents,
      withParents: false,
      search: search
    });

    const metadata = {
      start: page ? page * limit : 0,
      end: page ? (page * limit + limit - 1 >= items.length ? items.length : page * limit + limit - 1) : limit - 1,
      max: items.length >= 1 ? items.length - 1 : 0,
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

      for (const item of items) {
        const itemParents: Item[] = [];
        if (item.parents && item.parents[0]._parent) {
          for (const itemParent of item.parents) {
            itemParents.push({
              label: itemParent._parent.label,
              item_id: itemParent._parent.item_id,
              subsystem: itemParent._parent.subsystem,
              hw_type: itemParent._parent.hw_type
            })
          }
        }

        itemsWithName.push({
          label: item.label,
          item_id: item.item_id,
          hw_type: item.hw_type,
          subsystem: item.subsystem,
          parents: itemParents.length >= 1 ? itemParents : undefined
        });
      }
    }

    return {
      statusCode: HttpStatus.OK,
      data: {
        metadata: metadata,
        items: Architecture.sortByLabel(itemsWithName),
      },
    };
  }

  /** return item labels */
  @Post('v1/labels')
  async itemsByIds(@Body() items: ItemIds): Promise<LabelsResponseDTO> {
    let labels: Labels = {};
    let objectItems = await this.architectureService.getItemsByIds(items.item_ids);
    for (const objectItem of objectItems) {
      labels[objectItem.item_id] = objectItem.label;
    }

    return {
      statusCode: HttpStatus.OK,
      data: labels,
    };
  }

  @Get('v1/metrics')
  async getMetrics(): Promise<ArchitectureResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: this.architectureService.getClassesDef()
    };
  }

  /** return metrics by hw_type and subsystem */
  @Get('v1/hw_types/:hw_type/subsystems/:subsystem/metrics')
  async metricsByHwTypeAndSubsystem(
    @Param('hw_type') hw_type: string,
    @Param('subsystem') subsystem: string,
    @Query('type') type?: string
  ): Promise<MetricsResponseDTO> {
    let metrics: IMetric[] = [];
    const rows = await MetricsWrapper.getMetrics(hw_type, subsystem);
    for (const row of rows) {
      if (type && type === 'top') {
        if (row.top) {
          metrics.push({
            longLabel: 'longLabel' in row ? row.longLabel : undefined,
            label: row.label,
            metric: row.metric,
            unit: row.unit,
            shortcut: row.shortcut,
            defaultPrefix: row.defaultPrefix,
            defaultPrecision: row.defaultPrecision
          });
        }
      } else {
        metrics.push({
          longLabel: 'longLabel' in row ? row.longLabel : undefined,
          label: row.label,
          metric: row.metric,
          unit: row.unit,
          shortcut: row.shortcut,
          defaultPrefix: row.defaultPrefix,
          defaultPrecision: row.defaultPrecision
        });
      }
    }

    return {
      statusCode: HttpStatus.OK,
      data: Architecture.sortByLabel(metrics),
    };
  }

  /** regex preview */
  @Post('v1/regex')
  @HttpCode(200)
  @UseInterceptors(ArchitectureInterceptor)
  async regex(
    @Body() regex: RegexPreviewDTO,
    @Query('parents') withParents?: boolean,
    @Query('rootParent') withRootParent?: boolean,
    @Query('strict_acl') strict_acl = true, // for ArchitectureInterceptor
    @Query('withDeleted') withDeleted: boolean = false
  ): Promise<ItemsResponseDTO> {
    if (!regex.regex || !regex.subsystem || (!regex.class && !regex.hw_type && !regex.device)) {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'regex or subsystem is missing in request',
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const hwTypeOrClass = regex.hw_type ? regex.hw_type : regex.class;
    const reg = Array.isArray(regex.regex) ? regex.regex : [regex.regex];
    let items: Item[] = [];
    let objectItems: ObjectItem[] = [];
    if (hwTypeOrClass && regex.parents) {
      if (regex.parents.regex) {
        objectItems = await ItemRegexWrapper.getItemsByRegexParentsRegex(regex.parents.regex, hwTypeOrClass, regex.subsystem, reg, regex.parents.intersection, withDeleted);
      } else if (regex.parents.item_ids) {
        objectItems = await ItemRegexWrapper.getItemsByRegexParents(regex.parents.item_ids, hwTypeOrClass, regex.subsystem, reg, regex.parents.intersection, withDeleted);
      } else if (regex.parents.tags) {
        objectItems = await ItemRegexWrapper.getItemsByRegexParentsTag(regex.parents.tags, hwTypeOrClass, regex.subsystem, reg, regex.parents.intersection, withDeleted);
      }
    } else if (hwTypeOrClass && regex.device) {
      objectItems = await ItemRegexWrapper.getItemsByRegexDevice(regex.device, regex.subsystem, reg, withDeleted);
    } else if (hwTypeOrClass) {
      objectItems = await ItemRegexWrapper.getItemsByRegex(hwTypeOrClass, regex.subsystem, reg, withDeleted);
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'hw_type or parent is missing in request',
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    if (objectItems.length === 0) {
      return {
        statusCode: HttpStatus.OK,
        data: [],
      };
    }

    if (withParents) {
      let subsysFilter: string[] = undefined;
      if (regex.parents) {
        if (regex.parents.item_ids) {
          subsysFilter = (await this.architectureService.getItemsByIds(regex.parents.item_ids)).map(item => item.subsystem);
        } else if (regex.parents.regex) {
          subsysFilter = regex.parents.regex.map(parent => parent.subsystem);
        }
      }
      const parents = await this.architectureService.findParents(
        objectItems.map((obj) => {
          return obj.item_id;
        }),
        subsysFilter
      );
      for (const item of objectItems) {
        items.push({
          item_id: item.item_id,
          label: item.label,
          subsystem: item.subsystem,
          parents: parents[item.item_id] ? parents[item.item_id] : [],
        });
      }
    } else if (withRootParent) {
      const oItems = await getDataSource().getRepository(ObjectItem).find({
        relations: {
          parents: {
            _parent: true
          }
        }, where: {
          item_id: In(objectItems.map((obj) => {
            return obj.item_id;
          }))
        },
        withDeleted: withDeleted ? withDeleted : undefined
      });
      items = addRootParent(
        ObjectItemToArchItem(oItems)
      );
      items.forEach(item => item.parents = undefined);
    } else {
      items = objectItems.map(item => {
        return {
          item_id: item.item_id,
          label: item.label,
          subsystem: item.subsystem
        }
      });
    }

    if (regex.linuxExclude) {
      const excludeIds = await getLinuxExcludedIds();
      items = items.filter((item => !excludeIds.includes(item.item_id) && !item.item_id.startsWith('nohmc_')));
    }

    return {
      statusCode: HttpStatus.OK,
      data: Architecture.sortByLabel(items),
    };
  }

  /** multi regex preview */
  @ApiBody({
    isArray: true,
    type: RegexPreviewDTO,
  })
  @Post('v1/multiregex')
  @HttpCode(200)
  @UseInterceptors(ArchitectureInterceptor)
  async multiRegex(
    @Body() regexes: RegexPreviewDTO[],
    @Query('parents') withParents?: boolean,
    @Query('strict_acl') strict_acl = true // for ArchitectureInterceptor
  ): Promise<ItemsResponseDTO> {
    let items: Item[] = [];

    for (const regex of regexes) {
      const data = await this.regex(regex, withParents);
      items = items.concat(data.data.filter(item => items.findIndex(t => t.item_id === item.item_id) === -1))
    }

    return {
      statusCode: HttpStatus.OK,
      data: Architecture.sortByLabel(items),
    };
  }


  @Get('v1/aliases')
  @UseInterceptors(ArchitectureInterceptor)
  @UseGuards(DeviceManagerGuard)
  async getAliases(): Promise<ItemAliasesResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: Architecture.sortByLabel(
        await this.aliasService.getItemsWithAlias()
      ),
    };
  }

  /** update aliases */
  @ApiBody({
    isArray: true,
    type: Alias,
  })
  @Post('v1/aliases')
  @HttpCode(201)
  @UseInterceptors(ArchitectureInterceptor)
  @UseGuards(DeviceManagerGuard)
  async saveAliases(@Req() request, @Body() aliases: Alias[]): Promise<ItemsResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    const rated = await ACLCheck.rate(user.groups.map(group => group.group_id), aliases, true);
    aliases = rated.granted;

    let oldAlias;
    if (aliases.length === 1) {
      const aliasObj = await this.aliasService.getAliasByObjectItemId(aliases[0].item_id)
      aliasObj ? oldAlias = aliasObj.alias : oldAlias = aliases[0].alias
    }
    await this.aliasService.saveAliases(aliases);
    const items = await this.architectureService.getItemsByIds(aliases.map(item => item.item_id));

    for (const alias of aliases) {
      if (aliases.length === 1 && oldAlias !== alias) {
        Audit.log(request, auditEventId.ALIAS_EDIT, alias.alias, user.user_id);
      } else {
        Audit.log(request, auditEventId.ALIAS_ADD, alias.alias, user.user_id);
      }
    }
    return {
      statusCode: HttpStatus.OK,
      data: Architecture.sortByLabel(items.map(item => {
        return {
          item_id: item.item_id,
          label: item.label,
          subsystem: item.subsystem,
          hw_type: item.hw_type
        }
      })),
    };
  }

  /** import aliases */
  @Post('v1/aliases/import')
  @HttpCode(201)
  @UseInterceptors(FileInterceptor('file'))
  @UseGuards(DeviceManagerGuard)
  async importAliases(
    @Req() request,
    @UploadedFile(
      // why? Validation failed (current file type is text/csv, expected type is text/csv)
      // new ParseFilePipe({
      //   validators: [
      //     new FileTypeValidator({ fileType: "text/csv" }),
      //  ]
      // })
    )
    file: Express.Multer.File,
  ): Promise<ItemsResponseDTO> {

    if (!file.originalname.endsWith(".csv")) {
      throw new XormonException("File extension not supported", HttpStatus.BAD_REQUEST);
    }

    const csv = file.buffer.toString();
    const rows = csv.split("\n");
    let aliases: Alias[] = [];
    let firstRow = true;
    let header = [];
    let c = 0;
    for (const row of rows) {
      const columns = row.split(";");
      let data: Partial<Alias> = {};
      let i = 0;
      for (const column of columns) {
        if (firstRow) {
          header[i] = column.trim();
        } else {
          data[header[i]] = column.trim();
        }
        i++;
      }
      if (firstRow) {
        firstRow = false;
      }
      c++;
      if (data['item_id'] && data['alias']) {
        aliases.push({
          item_id: data['item_id'],
          alias: data['alias']
        })
      }
    }

    if (aliases.length === 0) {
      throw new XormonException("No aliases were imported", HttpStatus.BAD_REQUEST);
    }

    return await this.saveAliases(request, aliases);
  }

  /** export aliases */
  @Get('v1/aliases/export')
  @HttpCode(200)
  @UseGuards(DeviceManagerGuard)
  async exportAliases(@Query("ids") item_ids?: string): Promise<string> {
    const aliases = Architecture.sortByLabel(
      await this.aliasService.getItemsWithAlias(item_ids ? item_ids.split(",") : undefined)
    );

    let csv = 'item_id;label;alias;';
    for (const alias of aliases) {
      csv += `\n${alias.item_id};${alias.label};${alias.alias};`
    }

    return csv
  }
  /** delete all aliases */
  @Delete('v1/alias/')
  @HttpCode(201)
  @UseGuards(DeviceManagerGuard)
  async deleteAliases(@Req() request): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request);
    try {
      await this.aliasService.deleteAliases();
      return {
        statusCode: HttpStatus.OK,
        message: 'Aliases successfully deleted'
      };
    } catch (error) {
      console.error(error);
      throw new XormonException("An error occurred while deleting aliases", HttpStatus.BAD_REQUEST);
    }
  }

  // delete multiple aliases
  @Delete('v1/alias/multiple')
  @HttpCode(200)
  @UseGuards(DeviceManagerGuard)
  async deleteMultipleAliases(
    @Req() request: Request,
    @Body() itemIds: string[],
  ): Promise<BasicResponseDTO> {
    try {
      if (!itemIds || !Array.isArray(itemIds) || itemIds.length === 0) {
        throw new XormonException('No item ids provided', HttpStatus.BAD_REQUEST);
      }
      const user = await User.getUserByRequest(request);
      const aliasesToDelete = await this.aliasService.getAliasesByObjectItemIds(itemIds);
      await this.aliasService.deleteMultipleAliases(itemIds, request, user, aliasesToDelete);

      return {
        statusCode: HttpStatus.OK,
        message: 'Aliases successfully deleted',
      };
    } catch (error) {
      console.error(error);
      throw new XormonException(
        'An error occurred while deleting aliases',
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  /** delete alias */
  @Delete('v1/alias/:item_id')
  @HttpCode(201)
  @UseGuards(DeviceManagerGuard)
  async deleteAlias(@Req() request, @Param('item_id') itemId: string): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    if ((await ACLCheck.filter(user.groups.map(group => group.group_id), [{ item_id: itemId }], undefined, true)).length === 0) {
      throw new XormonException("User not manager of target item", HttpStatus.FORBIDDEN);
    }
    const aliasToDelete = (await this.aliasService.getAliasByObjectItemId(itemId)).alias;
    if (await this.aliasService.deleteAlias(itemId)) {
      Audit.log(request, auditEventId.ALIAS_DELETE, aliasToDelete, user.user_id);
      return {
        statusCode: HttpStatus.OK,
        message: 'Alias successfully deleted'
      };
    } else {
      throw new XormonException("An error occurred while deleting aliases", HttpStatus.BAD_REQUEST);
    }
  }

  /** item group metrics */
  @Post('v1/metrics')
  @HttpCode(200)
  async itemGroupMetrics(@Body() itemGroupMetricRequest: ItemGroupMetricRequest, @Query('type') type?: 'alerting' | 'customGroup' | 'exporter' | 'reporter' | 'alertingPing'): Promise<MetricsResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await ItemGroupWrapper.getMetricsByData(itemGroupMetricRequest, itemGroupMetricRequest.subsystem, itemGroupMetricRequest.hw_type, itemGroupMetricRequest.class, type, itemGroupMetricRequest.withDeleted),
    };
  }

  /** item group metrics */
  @Post('v1/grouped_metrics')
  @HttpCode(200)
  async itemGroupMetricsByMetricType(@Body() itemGroupMetricRequest: ItemGroupMetricRequest, @Query('type') type?: 'alerting' | 'customGroup' | 'exporter' | 'reporter'): Promise<GroupedMetricsResponseDTO> {

    const metrics = await ItemGroupWrapper.getMetricsByData(itemGroupMetricRequest, itemGroupMetricRequest.subsystem, itemGroupMetricRequest.hw_type, itemGroupMetricRequest.class, type)

    let groupedMetrics: GroupedMetrics = {};
    for (const metric of metrics) {
      const metricTypeLabel = metric?.metricTypeLabel && metric.metricTypeLabel !== "undefined" ? metric.metricTypeLabel : "Misc.";

      if (!groupedMetrics[metricTypeLabel]) {
        groupedMetrics[metricTypeLabel] = [];
      }
      groupedMetrics[metricTypeLabel].push(metric);
    }

    return {
      statusCode: HttpStatus.OK,
      data: groupedMetrics,
    };
  }


  /** item group preview */
  @Post('v1/preview')
  @HttpCode(200)
  @UseInterceptors(ArchitectureInterceptor)
  async preview(@Body() preview: ItemGroupPreview, @Query('parents') withParents?: boolean, @Query('rootParent') withRootParent?: boolean): Promise<ItemsResponseDTO> {

    if (!preview.subsystem || (!preview.regex && !preview.item_ids && !preview.tags) || (!preview.class && !preview.hw_type)) {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'request does not contain the necessary data',
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    let items: Item[] = [];
    // let objectItems: Item[] = await ItemGroupWrapper.getItemsByData(preview, preview.subsystem, preview.hw_type, preview.class ? preview.class : 'storage');

    let objectItems: Item[] = await ItemGroupWrapper.getItemsByData(preview, preview.subsystem, preview.hw_type, preview.class, undefined, preview.withDeleted);

    if (objectItems.length === 0) {
      return {
        statusCode: HttpStatus.OK,
        data: [],
      };
    }

    if (withParents) {
      let subsysFilter: string[] = undefined;
      if (preview.parents) {
        if (preview.parents.item_ids) {
          subsysFilter = (await this.architectureService.getItemsByIds(preview.parents.item_ids)).map(item => item.subsystem);
        } else if (preview.parents.regex) {
          subsysFilter = preview.parents.regex.map(parent => parent.subsystem);
        } else if (preview.parents.tags) {
          subsysFilter = preview.parents.tags.map(parent => parent.subsystem);
        }
      }
      const parents = await this.architectureService.findParents(
        objectItems.map((obj) => {
          return obj.item_id;
        }),
        subsysFilter
      );
      for (const item of objectItems) {
        items.push({
          item_id: item.item_id,
          label: item.label,
          subsystem: item.subsystem,
          parents: parents[item.item_id] ? parents[item.item_id] : [],
          deleted: item.deleted ? item.deleted : undefined
        });
      }
    } else if (withRootParent) {
      const oItems = await getDataSource().getRepository(ObjectItem).find({
        relations: {
          parents: {
            _parent: true
          }
        }, where: {
          item_id: In(objectItems.map((obj) => {
            return obj.item_id;
          }))
        },
        withDeleted: preview.withDeleted ? preview.withDeleted : undefined
      });
      items = addRootParent(
        ObjectItemToArchItem(oItems)
      );
      items.forEach(item => item.parents = undefined);
    } else {
      items = objectItems.map(item => {
        return {
          item_id: item.item_id,
          label: item.label,
          subsystem: item.subsystem,
          deleted: item.deleted ? item.deleted : undefined
        }
      });
    }

    if (preview.linuxExclude) {
      const idMap: { [key: string]: string } = {};
      for (const id of await getLinuxExcludedIds()) {
        idMap[id] = id;
      }
      items = items.filter(i => !idMap[i.item_id] && !i.item_id.startsWith('nohmc_'))
    }

    return {
      statusCode: HttpStatus.OK,
      data: Architecture.sortByLabel(items),
    };
  }

  /** multi item group preview */
  @ApiBody({
    isArray: true,
    type: ItemGroupPreview,
  })
  @Post('v1/multipreview')
  @HttpCode(200)
  @UseInterceptors(ArchitectureInterceptor)
  async multiPreview(@Body() previews: ItemGroupPreview[], @Query('parents') withParents?: boolean, @Query('rootParent') withRootParent?: boolean, @Query('intersection', new DefaultValuePipe(false), ParseBoolPipe) intersection?: boolean): Promise<ItemsResponseDTO> {
    let items: Item[] = [];

    for (const [i, preview] of previews.entries()) {
      const data = await this.preview(preview, withParents, withRootParent);
      if (i !== 0 && intersection) {
        items = items.filter(item => data.data.findIndex(t => t.item_id === item.item_id) !== -1);
      } else {
        items = items.concat(data.data.filter(item => items.findIndex(t => t.item_id === item.item_id) === -1))
      }
    }

    return {
      statusCode: HttpStatus.OK,
      data: Architecture.sortByLabel(items),
    };
  }
  /** return only root parents of items */
  @Get('device_group_items')
  async getDeviceGroupItems(@Req() request: Request, @Query('class') _class: string, @Query('hw_type') hw_type?: string, @Query('regex') regex?: boolean): Promise<DeviceGroupObjectItemsDTO> {
    const user = await User.getUserByRequest(request, true);
    const groupIds = user.groups.map(group => group.group_id);
    let deviceGroupItems = await this.architectureService.getDeviceGroupItems(_class, hw_type, groupIds);
    return {
      statusCode: HttpStatus.OK,
      data: deviceGroupItems.sort((a, b) => a?.label?.localeCompare(b?.label))
    }
  }
  /** for regex preview */
  @Post('device_group_items/regex')
  async getDeviceGroupItemsRegex(@Req() request: Request, @Body() regexPreview: RegexPreviewDTO): Promise<DeviceGroupObjectItemsDTO> {
    let objectItems = await this.architectureService.getDeviceGroupItemsWithRegex(regexPreview);
    return {
      statusCode: HttpStatus.OK,
      data: objectItems.sort((a, b) => a?.label?.localeCompare(b?.label))
    };
  }

  @Get('v1/subsystems/classification')
  @HttpCode(200)
  @UseInterceptors(AgentMappingInterceptor, MenuAccessInterceptor)
  async subsystemWithHwTypeAndClass(): Promise<ClassificationResponseDto> {
    return {
      statusCode: HttpStatus.OK,
      data: await this.architectureService.classAndHwTypeSubsystems()
    }
  }

  /** for exporter granularity option */
  @Get('v1/intervals/5min')
  async get5minIntervals(): Promise<HwTypeKeysResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await this.architectureService.get5minIntervals()
    };
  }
}
