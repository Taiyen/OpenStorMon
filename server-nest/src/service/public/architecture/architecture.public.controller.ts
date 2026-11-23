import { Body, Controller, DefaultValuePipe, Get, HttpStatus, Param, ParseBoolPipe, Post, Query, Req, UseInterceptors, UsePipes } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ClassesResponseDTO, HwTypesResponseDTO, Item, ItemsResponseDTO, ItemsSearchResponseDTO, MetricsResponseDTO, PropsResponseDTO, PUBLIC_NAME_OPS, SubsystemsResponseDTO, VendorKeysResponseDTO } from '@dto/architecture.dto';
import { PublicItemsRequestDTO, PublicItemsResponseDTO, PublicMetadataVersionResponseDTO, PublicMetricsResponseDTO, PublicPageChartsResponseDTO, PublicPropertyDTO, PublicRelationsResponseDTO, PublicWithheldMetricsResponseDTO } from './architecture.public.dto';
import { ArchitectureInterceptor } from '@xormon/interceptor/architecture.interceptor';
import { ArchitectureService } from '@xormon/service/architecture/architecture.service';
import { ClassKey } from "@const/class.constants";;;
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { JoiValidationPipe } from '@xormon/pipe/joiValidation.pipe';
import { Request } from 'express';
import * as Joi from 'joi';
import { ApiKey } from '../ApiKey';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { isTypedFlag, toPublicPropertyList } from '../common/property-list';
import { requirePublicCaller } from '../common/public-caller';
import { Item as ItemClass } from '@xormon/service/configuration/Item';
import { ItemsPublicService } from './items.public.service';
import { RelationsPublicService } from './relations.public.service';
import { parseIpSearch, searchIpAddresses } from './ip-search';
import { sortItemsLikeUi } from '../common/item.public.resolve';
import { PublicObjectDisplay } from './object-display.public';
import { decorateRootParent } from '../common/object-pages';
import { literalContains, matchesName, parseNameSearch } from './name-search';
import { MetadataRegistry } from '@xormon/service/metrics/MetadataRegistry';
import { MetricFamilies } from '@xormon/service/metrics/MetricFamilies';
import { chartMembersOf } from './page-chart-members.public';

export const ITEMS_BODY_SCHEMA = Joi.object({
  subject: Joi.object({
    class: Joi.string().optional(),
    hw_type: Joi.string().optional(),
    subsystem: Joi.string().optional(),
    names: Joi.array().items(Joi.string().min(1)).min(1).optional(),
    container: Joi.object({
      label: Joi.string().optional(),
      item_id: Joi.string().optional(),
      hw_type: Joi.string().optional(),
      subsystem: Joi.string().optional(),
    }).or('label', 'item_id').optional(),
    devices: Joi.boolean().optional(),
  }).without('devices', ['names', 'container']).required(),
  conditions: Joi.array().items(Joi.object({
    axis: Joi.string().optional(),
    key: Joi.string().required(),
    op: Joi.string().valid('eq', 'ne', 'gt', 'ge', 'lt', 'le', 'contains', 'older_than', 'newer_than').required(),
    value: Joi.alternatives().try(Joi.string(), Joi.number()).required(),
    unit: Joi.string().optional(),
  })).optional(),
  count: Joi.boolean().optional(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(1000).default(100),
});

const RELATIONS_QUERY_SCHEMA = Joi.object({
  direction: Joi.string().valid('parents', 'children', 'ancestry').required(),
  kind: Joi.string().optional(),
  hw_type: Joi.string().optional(),
  item_hw_type: Joi.string().optional(),
  item_subsystem: Joi.string().optional(),
  depth: Joi.number().integer().min(1).max(10).optional(),
});

@ApiTags('PublicArchitecture')
@Controller('api/public/v1/architecture')
export class ArchitecturePublicController {
  constructor(
    private readonly architectureService: ArchitectureService,
    private readonly itemsPublicService: ItemsPublicService,
    private readonly relationsPublicService: RelationsPublicService,
  ) { }

  @ApiOperation({ summary: 'List or count items the apiKey owner may see, with an optional property filter and named parent' })
  @ApiBody({ type: PublicItemsRequestDTO })
  @ApiResponse({ status: HttpStatus.OK, type: PublicItemsResponseDTO })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST })
  @ApiResponse({ status: HttpStatus.FORBIDDEN })
  @ApiResponse({ status: HttpStatus.NOT_FOUND })
  @ApiResponse({ status: HttpStatus.CONFLICT })
  @Post('items')
  @UsePipes(new JoiValidationPipe(ITEMS_BODY_SCHEMA))
  async listItems(@Req() request: Request, @Body() body: PublicItemsRequestDTO): Promise<PublicItemsResponseDTO> {
    const caller = await requirePublicCaller(request);
    const data = await this.itemsPublicService.query(caller, body);
    const objects = [...(data.items ?? []), ...(data.items ?? []).map((row) => row.root_parent), ...(data.container ? [data.container] : [])];
    const display = await PublicObjectDisplay.for(objects);
    return {
      statusCode: HttpStatus.OK,
      data: {
        ...data,
        // root parents get labels and pages too
        ...(data.items ? { items: data.items.map((row) => decorateRootParent(display, display.decorate(row))) } : {}),
        ...(data.container ? { container: display.decorate(data.container) } : {}),
      },
    };
  }

  @ApiOperation({ summary: 'Parents, children or ancestry of one item the apiKey owner may see' })
  @ApiParam({ name: 'item_ref', description: 'Item id, or a URL-encoded name' })
  @ApiQuery({ name: 'direction', required: true, enum: ['parents', 'children', 'ancestry'] })
  @ApiQuery({ name: 'kind', required: false, type: String })
  @ApiQuery({ name: 'hw_type', required: false, type: String })
  @ApiQuery({ name: 'item_hw_type', required: false, type: String })
  @ApiQuery({ name: 'item_subsystem', required: false, type: String })
  @ApiQuery({ name: 'depth', required: false, type: Number })
  @ApiResponse({ status: HttpStatus.OK, type: PublicRelationsResponseDTO })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST })
  @ApiResponse({ status: HttpStatus.FORBIDDEN })
  @ApiResponse({ status: HttpStatus.NOT_FOUND })
  @ApiResponse({ status: HttpStatus.CONFLICT })
  @Get('relations/:item_ref')
  async getRelations(
    @Req() request: Request,
    @Param('item_ref') itemRef: string,
    @Query(new JoiValidationPipe(RELATIONS_QUERY_SCHEMA)) query: { direction: 'parents' | 'children' | 'ancestry'; kind?: string; hw_type?: string; item_hw_type?: string; item_subsystem?: string; depth?: number },
  ): Promise<PublicRelationsResponseDTO> {
    const caller = await requirePublicCaller(request);
    const data = await this.relationsPublicService.query(caller, itemRef, query);
    const display = await PublicObjectDisplay.for([data.item, ...data.items]);
    return {
      statusCode: HttpStatus.OK,
      data: {
        ...data,
        item: display.decorate(data.item),
        items: data.items.map((row) => display.decorate(row)),
      },
    };
  }

  /** return devices (root items) */
  @Get('devices')
  async getDevices(@Req() request: Request): Promise<ItemsResponseDTO>  {
    const user = await ApiKey.getUserByRequest(request, true);

    let devices = await this.architectureService.getRootItems(true);
    const ids = await ACLCheck.filterItems(user.groups.map(g => g.group_id), devices.map(i => i.item_id));
    devices = devices.filter(item => ids.includes(item.item_id));

    const rows = devices.map(device => {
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
    });
    const display = await PublicObjectDisplay.for(rows);

    return {
      statusCode: HttpStatus.OK,
      data: rows.map(row => display.decorate(row)),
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

  /** return subsystems  */
  @Get('v1/subsystems')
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
      data: subsystems
    };
  }

  /** return metrics by class/subsystem, merged across every hw_type of the class if hw_type is omitted */
  @Get('v1/metrics')
  async getMetrics(
    @Query('class') className?: string,
    @Query('hw_type') hwType?: string,
    @Query('subsystem') subsystem?: string,
  ): Promise<MetricsResponseDTO> {
    const hwTypes = hwType
      ? [hwType]
      : (await this.architectureService.getHwTypes(false, className)).map((h) => h.hw_type);

    const metrics = hwTypes.length ? await MetricsWrapper.getMetrics(hwTypes, subsystem) : [];

    return {
      statusCode: HttpStatus.OK,
      data: metrics.map(metric => {
        return {
          metric: metric.metric,
          label: metric.label,
          shortcut: metric.shortcut,
          unit: metric.unit
        };
      }),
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

  // fingerprint is built once per backend process, not per request
  @ApiOperation({ summary: 'Revision of the metric and property definitions, for clients that keep them' })
  @ApiResponse({ status: HttpStatus.OK, type: PublicMetadataVersionResponseDTO })
  @Get('metadata/version')
  async getMetadataVersion(): Promise<PublicMetadataVersionResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: { definitions_revision: await MetadataRegistry.revision() },
    };
  }

  /** return metrics by hw_type and subsystem */
  @ApiOperation({ summary: 'Metrics of a class / hw_type / subsystem, with what their definitions state' })
  @ApiResponse({ status: HttpStatus.OK, type: PublicMetricsResponseDTO })
  @Get('class/:class/hw_type/:hw_type/subsystem/:subsystem/metrics')
  async getHwTypeSubsystemMetrics(@Param('class') _class: string, @Param('hw_type') hwType: string, @Param('subsystem') subsystem: string): Promise<PublicMetricsResponseDTO>  {
    [_class, hwType, subsystem] = await this.architectureService.checkClassHwTypeSubsystem(_class, hwType, subsystem);
    const metrics = await MetadataRegistry.metricsOf(hwType, subsystem);
    const usual = MetricFamilies.grainDefaults(hwType, subsystem);
    const familyUsual = MetricFamilies.familyDefaults(hwType, subsystem);

    return {
      statusCode: HttpStatus.OK,
      data: metrics.map(metric => {
        return {
          metric: metric.metric,
          label: metric.label,
          shortcut: metric.shortcut,
          unit: metric.unit,
          long_label: metric.long_label,
          description: metric.description,
          value_type: metric.value_type,
          unit_state: metric.unit_state,
          unit_note: metric.unit_note,
          unit_said: metric.unit_said,
          precision: metric.precision,
          derived_from: metric.derived_from,
          rollup: metric.rollup,
          family: MetricFamilies.familyOf(hwType, subsystem, metric.metric),
          grain_default: usual.includes(metric.metric),
          family_default: familyUsual.includes(metric.metric),
          ...(metric.capacity_roles?.length ? { capacity_roles: metric.capacity_roles } : {}),
        }
      }),
    };
  }

  /** columns deliberately not exposed as metrics, with the reason */
  @ApiOperation({ summary: 'Stored columns of a class / hw_type / subsystem that are not offered as metrics, with the reason' })
  @ApiResponse({ status: HttpStatus.OK, type: PublicWithheldMetricsResponseDTO })
  @Get('class/:class/hw_type/:hw_type/subsystem/:subsystem/metrics/withheld')
  async getHwTypeSubsystemWithheldMetrics(@Param('class') _class: string, @Param('hw_type') hwType: string, @Param('subsystem') subsystem: string): Promise<PublicWithheldMetricsResponseDTO> {
    [_class, hwType, subsystem] = await this.architectureService.checkClassHwTypeSubsystem(_class, hwType, subsystem);
    const classKey = await MetricsWrapper.findClassKey(hwType);
    return {
      statusCode: HttpStatus.OK,
      data: classKey ? MetadataRegistry.withheldOf(classKey, hwType, subsystem) : [],
    };
  }

  /** chart, tab and table titles of a kind's pages, with the metrics each draws */
  @ApiOperation({ summary: 'Chart, tab and table titles on the pages of a class / hw_type / subsystem, with the metrics each draws' })
  @ApiQuery({ name: 'item_id', required: false, type: String, description: 'One object of the kind: rows drawn from children also carry members, the children its page draws them from (null where the page does not draw the title).' })
  @ApiResponse({ status: HttpStatus.OK, type: PublicPageChartsResponseDTO })
  @Get('class/:class/hw_type/:hw_type/subsystem/:subsystem/charts')
  async getHwTypeSubsystemCharts(@Param('class') _class: string, @Param('hw_type') hwType: string, @Param('subsystem') subsystem: string,
    @Query('item_id') itemId?: string, @Req() request?: Request): Promise<PublicPageChartsResponseDTO> {
    [_class, hwType, subsystem] = await this.architectureService.checkClassHwTypeSubsystem(_class, hwType, subsystem);
    const classKey = await MetricsWrapper.findClassKey(hwType);
    const rows = classKey ? MetadataRegistry.chartsOf(classKey, hwType, subsystem) : [];
    return {
      statusCode: HttpStatus.OK,
      data: itemId ? await chartMembersOf(rows, await requirePublicCaller(request), itemId, hwType, subsystem, request) : rows,
    };
  }

  /** return properties by hw_type and subsystem; `?typed=true` adds type / unit / defaultPrefix from the dictionary */
  @ApiOperation({ summary: 'Configuration properties (dictionary) of a class / hw_type / subsystem' })
  @ApiQuery({ name: 'typed', required: false, type: Boolean, description: 'true: rows carry type, unit and defaultPrefix from the dictionary (null where it is silent), and allowed_values where a documented source closes the set of values (null otherwise). Without it the rows are {property_name, label} as before.' })
  @ApiResponse({ status: HttpStatus.OK, type: PropsResponseDTO })
  @Get('class/:class/hw_type/:hw_type/subsystem/:subsystem/properties')
  async getHwTypeSubsystemProperties(@Param('class') _class: string, @Param('hw_type') hwType: string, @Param('subsystem') subsystem: string, @Query('typed') typed?: string): Promise<PropsResponseDTO>  {
    [_class, hwType, subsystem] = await this.architectureService.checkClassHwTypeSubsystem(_class, hwType, subsystem);
    const properties = MetricsWrapper.getConfiguration(_class as ClassKey, hwType, subsystem);
    let props: PublicPropertyDTO[] = toPublicPropertyList(properties, isTypedFlag(typed));
    if (isTypedFlag(typed)) {
      const values = MetadataRegistry.propertyValuesOf(_class as ClassKey, hwType, subsystem);
      props = props.map(row => ({ ...row, allowed_values: values.get(row.property_name) ?? null }));
    }

    return {
      statusCode: HttpStatus.OK,
      data: props
    }
  }

  /** return items by hw_type and subsystem */
  @Get('class/:class/hw_type/:hw_type/subsystem/:subsystem/items')
  async itemsByHwTypeAndSubsystem(
    @Req() request: Request,
    @Param('class') _class: string,
    @Param('hw_type') hw_type: string,
    @Param('subsystem') subsystem: string
  ): Promise<ItemsResponseDTO> {
    [_class, hw_type, subsystem] = await this.architectureService.checkClassHwTypeSubsystem(_class, hw_type, subsystem);
    const items = await this.architectureService.getByHwTypeAndSubsystem(hw_type, subsystem);

    const user = await ApiKey.getUserByRequest(request, true);
    const filtered = await ACLCheck.filter(user.groups.map(group => group.group_id), items);
    const rows = filtered.map(item => {
      return {
        item_id: item.item_id,
        label: item.label,
        hw_type: item.hw_type,
        subsystem: item.subsystem
      }
    });
    const display = await PublicObjectDisplay.for(rows);

    return {
      statusCode: HttpStatus.OK,
      data: rows.map(row => display.decorate(row)),
    };
  }

  /** return parents subsystems by hw_type and subsytem */
  @Get('class/:class/subsystems/:subsystem/parents')
  async parentsByClassAndSubsystem(
    @Req() request: Request,
    @Param('class') _class: string,
    @Param('subsystem') subsystem: string
  ): Promise<SubsystemsResponseDTO> {

    if (_class === 'virtualization' && subsystem === 'vm') {
      return {
        statusCode: HttpStatus.OK,
        data: this.architectureService.getVirtCrossPlatformParents()
      };
    }

    const user = await ApiKey.getUserByRequest(request, true);
    const data = await this.architectureService.findParentSubsystems(subsystem, undefined, _class);

    // NOTE: should only be a single subsystem
    for (const subsystem of data) {
      subsystem.items = await ACLCheck.filter(user.groups.map(group => group.group_id), subsystem.items);
    }

    return {
      statusCode: HttpStatus.OK,
      data,
    };
  }

  /** search items */
  @ApiQuery({ name: 'ip_op', required: false, enum: ['eq', 'prefix', 'suffix', 'contains', 'range', 'subnet'], description: 'Optional exact IP operation. Bare ip= keeps legacy contains behavior.' })
  @ApiQuery({ name: 'ip_from', required: false, type: String })
  @ApiQuery({ name: 'ip_to', required: false, type: String })
  @ApiQuery({ name: 'name_op', required: false, enum: [...PUBLIC_NAME_OPS], description: 'Optional name operation on search: eq, prefix, suffix or contains, all ignoring case, with the name taken literally. The answer\'s metadata.name_filter echoes it. Without it search keeps its legacy contains behavior.' })
  @ApiQuery({ name: 'ip_cidr', required: false, type: String })
  @Get('search')
  async search(
    @Req() request: Request,
    @Query('subsystem') subsystem?: string,
    @Query('hw_type') hw_type?: string,
    @Query('class') _class?: string,
    @Query('parents') parents?: string[],
    @Query('search') search?: string,
    @Query('ip') ip?: string,
    @Query('wwn') wwn?: string,
    @Query('mac') mac?: string,
    @Query('volid') volid?: string,
    @Query('tag') tag?: string | string[],
    @Query('regex') regex?: string,
    @Query('health_status') health_status?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('withAgentData', new DefaultValuePipe(false), ParseBoolPipe) withAgentData?: boolean,
    @Query('withMapping', new DefaultValuePipe(false), ParseBoolPipe) withMapping?: boolean,
    @Query('ip_op') ip_op?: string,
    @Query('ip_from') ip_from?: string,
    @Query('ip_to') ip_to?: string,
    @Query('ip_cidr') ip_cidr?: string,
    @Query('name_op') name_op?: string
  ): Promise<ItemsSearchResponseDTO> {
    const user = await ApiKey.getUserByRequest(request, true);

    const ipFilter = parseIpSearch({ ip, ip_op, ip_from, ip_to, ip_cidr });
    const nameFilter = parseNameSearch({ search, name_op });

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
      // db gets a literal "contains" superset when a name op is given; the exact op is applied to the rows below
      search: nameFilter ? literalContains(nameFilter.value) : search,
      withAgentData: withAgentData,
      withMappingData: withMapping
    });
    if (nameFilter) items = items.filter(item => matchesName(item.label, nameFilter));

    const extra: Record<string, unknown> = {};
    if (ip?.trim() && !ipFilter) extra.ip = ip.trim();
    if (wwn?.trim()) extra.wwn = wwn.trim();
    if (mac?.trim()) extra.mac = mac.trim();
    if (volid?.trim()) extra.volid = volid.trim();
    if (regex?.trim()) extra.regex = regex.trim();
    if (health_status?.trim()) extra.healthStatus = health_status.trim();
    if (tag !== undefined && tag !== null && tag !== '') extra.tag = tag;
    if (Object.keys(extra).length) {
      const found = await ItemClass.search({
        ...extra,
        ...(hw_type ? { hwType: hw_type } : {}),
        ...(_class ? { className: _class } : {}),
        ...(subsystem ? { subsystem } : {}),
      });
      const allowed = new Set(found.map(row => row.item_id));
      items = items.filter(item => allowed.has(item.item_id));
    }

    const matchingIps = ipFilter ? await searchIpAddresses(ipFilter) : undefined;
    if (matchingIps) items = items.filter(item => matchingIps.has(item.item_id));

    const ids = await ACLCheck.filterItems(user.groups.map(g => g.group_id), items.map(i => i.item_id));
    items = items.filter(item => ids.includes(item.item_id));

    // Stable tie-breaking keeps same-named objects on consistent pages.
    if (ipFilter) items = sortItemsLikeUi(items.sort((a, b) => a.item_id.localeCompare(b.item_id)));

    const metadata = {
      start: page ? page * limit : 0,
      end: page ? (page * limit + limit - 1 >= items.length ? items.length : page * limit + limit - 1) : limit - 1,
      max: items.length >= 1 ? items.length - 1 : 0,
      page: page ? +page : 0,
      ...(ipFilter || nameFilter ? { total: items.length, limit: +limit } : {}),
      ...(ipFilter ? { ip_filter: { version: 1, ...ipFilter } } : {}),
      ...(nameFilter ? { name_filter: { version: 1, ...nameFilter } } : {}),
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
            ...(ipFilter || nameFilter ? { total: metadata.total, limit: metadata.limit } : {}),
            ...(ipFilter ? { ip_filter: metadata.ip_filter } : {}),
            ...(nameFilter ? { name_filter: metadata.name_filter } : {}),
          },
          items: [],
        },
      };
    }

    if (items.length >= 1) {
      items = items.slice(metadata.start, metadata.end + 1);

      for (const item of items) {
        itemsWithName.push({
          label: item.label,
          ...(matchingIps ? { matched_ips: matchingIps.get(item.item_id) ?? [] } : {}),
          item_id: item.item_id,
          hw_type: item.hw_type,
          class: item.hw_type_entity.class,
          subsystem: item.subsystem,
          // filled below for the whole page
          parents: [],
          agent: item.agent && item.agent?._agent ? {
            last_data: item.agent._agent.updatedAt.toISOString(),
            version: item.agent._agent.properties
              ? item.agent._agent.properties.find(p => p.property_name === 'version')?.property_value
              : undefined,
          } : undefined,
          wwn: item.hw_type_entity.class === 'san' && item.mappings?.length ? item.mappings?.filter(m => m.target === false).map(m => m.wwn) : undefined,
          host_wwns: item.hw_type_entity.class === 'san' && item.mappings?.length ? item.mappings?.filter(m => m.target === true).map(m => m.wwn) : undefined,
          lun_id: item.hw_type_entity.class === 'storage' && ['volume', 'lun', 'volume_copy'].includes(item.subsystem) && item.mappings?.length ? item.mappings?.filter(m => m.target === false).map(m => m.wwn) : undefined,
        });
      }

      // parents distinguish same-named child items (e.g. ports); fetched only for this page, not the whole match set
      await this.relationsPublicService.fillParents(user.groups.map(g => g.group_id), itemsWithName);

      const display = await PublicObjectDisplay.for([...itemsWithName, ...itemsWithName.flatMap(row => row.parents ?? [])]);
      itemsWithName = itemsWithName.map(row => ({
        ...display.decorate(row),
        parents: (row.parents ?? []).map(parent => display.decorate(parent)),
      }));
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
