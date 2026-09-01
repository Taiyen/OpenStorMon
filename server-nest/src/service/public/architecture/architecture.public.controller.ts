import { Controller, DefaultValuePipe, Get, HttpStatus, Param, ParseBoolPipe, Query, Req, UseInterceptors } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ClassesResponseDTO, HwTypesResponseDTO, Item, ItemsResponseDTO, ItemsSearchResponseDTO, MetricsResponseDTO, Property, PropsResponseDTO, SubsystemsResponseDTO, VendorKeysResponseDTO } from '@xormon/common/architecture.dto';
import { ArchitectureInterceptor } from '@xormon/interceptor/architecture.interceptor';
import { ArchitectureService } from '@xormon/service/architecture/architecture.service';
import { ClassKey } from "@const/class.constants";;;
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { Request } from 'express';
import { ApiKey } from '../ApiKey';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';

@ApiTags('PublicArchitecture')
@Controller('api/public/v1/architecture')
export class ArchitecturePublicController {
  constructor(
    private readonly architectureService: ArchitectureService
  ) { }

  /** return devices (root items) */
  @Get('devices')
  async getDevices(@Req() request: Request): Promise<ItemsResponseDTO>  {
    const user = await ApiKey.getUserByRequest(request, true);

    let devices = await this.architectureService.getRootItems(true);
    const ids = await ACLCheck.filterItems(user.groups.map(g => g.group_id), devices.map(i => i.item_id));
    devices = devices.filter(item => ids.includes(item.item_id));

    return {
      statusCode: HttpStatus.OK,
      data: devices.map(device => {
        return {
          item_id: device.item_id,
          label: device.label,
          hw_type: device.hw_type,
          class: device.hw_type_entity.class,
          subsystem: device.subsystem,
          hostcfg_id: device.hostcfg_relations
            ? device.hostcfg_relations[0]?._hostcfg.hostcfg_id
            : undefined
        }
      }),
    };
  }

  /** return classes */
  @UseInterceptors(ArchitectureInterceptor)
  @Get('classes')
  async getClasses(): Promise<ClassesResponseDTO>  {
    let classes = await this.architectureService.getClasses();

    return {
      statusCode: HttpStatus.OK,
      data: classes,
    };
  }

  /** return hw_types by class */
  @Get('class/:class/hw_types')
  async getClassHwTypes(@Param('class') _class: string, @Query("list_models", new ParseBoolPipe({optional: true})) list_models: boolean = false): Promise<HwTypesResponseDTO>  {
    _class = await this.architectureService.checkClass(_class);
    let hwTypes = await this.architectureService.getHwTypes(false, _class, list_models);

    return {
      statusCode: HttpStatus.OK,
      data: hwTypes,
    };
  }

  /** return subsystems by hw_type */
  @Get('class/:class/hw_type/:hw_type/subsystems')
  async getHwTypeSubsystems(@Param('class') _class: string, @Param('hw_type') hwType: string): Promise<SubsystemsResponseDTO>  {
    _class = await this.architectureService.checkClass(_class);
    hwType = await this.architectureService.checkHwType(_class, hwType);
    let subsystems = await this.architectureService.getSubsystems(false, undefined, hwType);

    return {
      statusCode: HttpStatus.OK,
      data: subsystems.map(subsystem => {
        return {
          label: subsystem.label,
          subsystem: subsystem.subsystem
        }
      }),
    };
  }

  /** return metrics by hw_type and subsystem */
  @Get('class/:class/hw_type/:hw_type/subsystem/:subsystem/metrics')
  async getHwTypeSubsystemMetrics(@Param('class') _class: string, @Param('hw_type') hwType: string, @Param('subsystem') subsystem: string): Promise<MetricsResponseDTO>  {
    [_class, hwType, subsystem] = await this.architectureService.checkClassHwTypeSubsystem(_class, hwType, subsystem);
    let metrics = await MetricsWrapper.getMetrics(hwType, subsystem);

    return {
      statusCode: HttpStatus.OK,
      data: metrics.map(metric => {
        return {
          metric: metric.metric,
          label: metric.label,
          shortcut: metric.shortcut,
          unit: metric.unit
        }
      }),
    };
  }

  /** return properties by hw_type and subsystem */
  @Get('class/:class/hw_type/:hw_type/subsystem/:subsystem/properties')
  async getHwTypeSubsystemProperties(@Param('class') _class: string, @Param('hw_type') hwType: string, @Param('subsystem') subsystem: string): Promise<PropsResponseDTO>  {
    [_class, hwType, subsystem] = await this.architectureService.checkClassHwTypeSubsystem(_class, hwType, subsystem);
    let props: Property[] = [];
    const properties = MetricsWrapper.getConfiguration(_class as ClassKey, hwType, subsystem);
    for (const propertyKey in properties) {
      props.push({
        property_name: propertyKey,
        label: properties[propertyKey] && properties[propertyKey].label ? properties[propertyKey].label : propertyKey
      })
    }

    return {
      statusCode: HttpStatus.OK,
      data: props
    }
  }

  /** return items by hw_type and subsystem */
  @Get('class/:class/hw_type/:hw_type/subsystem/:subsystem/items')
  async itemsByHwTypeAndSubsystem(@Param('class') _class: string, @Param('hw_type') hw_type: string, @Param('subsystem') subsystem: string): Promise<ItemsResponseDTO> {
    [_class, hw_type, subsystem] = await this.architectureService.checkClassHwTypeSubsystem(_class, hw_type, subsystem);
    let items = await this.architectureService.getByHwTypeAndSubsystem(hw_type, subsystem);

    return {
      statusCode: HttpStatus.OK,
      data: items.map(item => {
        return {
          item_id: item.item_id,
          label: item.label,
          hw_type: item.hw_type,
          subsystem: item.subsystem
        }
      }),
    };
  }

  /** search items */
  @Get('search')
  async search(
    @Req() request: Request,
    @Query('subsystem') subsystem?: string,
    @Query('hw_type') hw_type?: string,
    @Query('class') _class?: string,
    @Query('parents') parents?: string[],
    @Query('search') search?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('withAgentData', new DefaultValuePipe(false), ParseBoolPipe) withAgentData?: boolean
  ): Promise<ItemsSearchResponseDTO> {
    const user = await ApiKey.getUserByRequest(request, true);

    limit = limit !== undefined && limit > 0
      ? limit < 1000
        ? limit
        : 1000
      : 50;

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
      search: search,
      withAgentData: withAgentData,
    });

    const ids = await ACLCheck.filterItems(user.groups.map(g => g.group_id), items.map(i => i.item_id));
    items = items.filter(item => ids.includes(item.item_id));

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
              hw_type: itemParent._parent.hw_type,
            })
          }
        }

        itemsWithName.push({
          label: item.label,
          item_id: item.item_id,
          hw_type: item.hw_type,
          class: item.hw_type_entity.class,
          subsystem: item.subsystem,
          parents: itemParents.length >= 1 ? itemParents : undefined,
          agent: item.agent && item.agent?._agent ? {
            last_data: item.agent._agent.updatedAt.toISOString(),
            version: item.agent._agent.properties
              ? item.agent._agent.properties.find(p => p.property_name === 'version')?.property_value
              : undefined,
          } : undefined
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
}
