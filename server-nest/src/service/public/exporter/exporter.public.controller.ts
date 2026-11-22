import { Body, Controller, ForbiddenException, Get, HttpException, HttpStatus, NotFoundException, Param, Post, Query, Req, Res, UnauthorizedException, UsePipes } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { EXPORT_TYPE, ExporterValuesInterval, ExporterValuesIntervalMap } from "@const/exporter.constants";
import { ExportConfigurationRequestDTO, ExportTimeseriesRequestDTO, ExporterHistoryResponseDTO, PublicExportCapacityTableRequestDTO, PublicExportDashboardGraphRequestDTO, PublicExportMappingRequestDTO, PublicExportTimeseriesRequestDTO, PublicExportTopologyRequestDTO } from "@dto/exporter.dto";
import { JoiValidationPipe } from "@xormon/pipe/joiValidation.pipe";
import { Exporter } from "@xormon/service/exporter/Exporter";
import { ExporterFormatter } from "@xormon/service/exporter/ExporterFormatter";
import { ExporterService } from "@xormon/service/exporter/exporter.service";
import { Request, Response } from 'express';
import * as Joi from 'joi';
import { ApiKey } from "../ApiKey";
import { Item, Property, PropsResponseDTO } from "@dto/architecture.dto";
import { ItemGroupWrapper } from "@xormon/service/custom_group/ItemGroupWrapper";
import { CustomGroupWrapper } from "@xormon/service/custom_group/CustomGroupWrapper";
import { License } from "@xormon/config/License";
import { XormonException } from "@xormon/exception/xormon.exception";
import { getDataSource } from "@xormon/config/dataSource";
import { ObjectItem } from "@entity/objectItem.entity";
import { Any, In } from "typeorm";
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { DashboardItem } from "@entity/dashboardItem.entity";
import { DashboardWrapper } from "@xormon/service/dashboard/DashboardWrapper";
import { Grafana } from "@xormon/service/dashboard/Grafana";
import { Settings } from '@xormon/service/configuration/Settings';
import { User } from "../../users/User";
import { DashboardPageItem } from "@entity/dashboardPageItem.entity";
import { requirePublicCaller } from "../common/public-caller";
import { isTypedFlag, toPublicPropertyList } from "../common/property-list";
import { topologyRowsForItem } from "./topology-row-scope";
import { topologyWithNodes } from "./topology-nodes.public";
import { distribution, DISTRIBUTION_BODY_SCHEMA } from "./distribution";
import { AGGREGATE_BODY_SCHEMA } from "./aggregate-body.schema";
import { AggregateScopePublicService } from "./aggregate-scope.public.service";
import { ConfigurationPublicService } from "./configuration.public.service";
import { PublicAggregateRequestDTO, PublicCapacityRequestDTO, PublicConfigurationRequestDTO } from "./exporter.public.dto";
import { ClassKey } from "@const/class.constants";
import { Storage } from "@xormon/service/metrics/class/Storage";
import { Prediction } from "@xormon/service/metrics/Prediction";
import { PublicItemResolver } from "../common/public-item.resolver";
import { classPageMaps, TopologyCatalog, topologiesForSubject, topologyTypeRows, topologyTypesFromCatalog } from "./topology-types.public";
import { MenuHandler } from "@xormon/service/menu/MenuHandler";
import { ACLCheck } from "@xormon/service/acl/ACLCheck";
import { aggregateRawSamples, RawAggregateBody, RAW_AGGREGATE_SCHEMA } from './raw-aggregate';
import { PublicObjectDisplay } from '../architecture/object-display.public';
import { pageOf } from '../common/object-pages';


const CONFIGURATION_BODY_SCHEMA = Joi.object({
    uuids: Joi.array().items(Joi.string(), Joi.number()).optional(),
    names: Joi.array().items(Joi.string().min(1)).min(1).optional(),
    subject: Joi.object({
        class: Joi.string().optional(),
        hw_type: Joi.string().optional(),
        subsystem: Joi.string().optional(),
    }).min(1).optional(),
    properties: Joi.alternatives().try(Joi.array().items(Joi.string()), Joi.string().valid('*')).optional(),
    conditions: Joi.array().items(Joi.object({
        axis: Joi.string().optional(),
        key: Joi.string().required(),
        op: Joi.string().valid('eq', 'ne', 'gt', 'ge', 'lt', 'le', 'contains', 'older_than', 'newer_than').required(),
        value: Joi.alternatives().try(Joi.string(), Joi.number()).required(),
        unit: Joi.string().optional(),
    })).optional(),
    typed: Joi.boolean().optional(),
    uiVisible: Joi.boolean().optional(),
    view: Joi.string().valid('ui', 'all').optional(),
    format: Joi.string().optional()
}).or('uuids', 'names', 'subject');

@ApiTags('PublicExporter')
@Controller('api/public/v1/exporter')
export class ExporterPublicController {
    constructor(
        private readonly exporterService: ExporterService,
        private readonly configurationPublicService: ConfigurationPublicService,
        private readonly aggregateScopePublicService: AggregateScopePublicService,
        private readonly itemResolver: PublicItemResolver,
    ) { }

    @Post('timeseries/raw-aggregate')
    @UsePipes(new JoiValidationPipe(RAW_AGGREGATE_SCHEMA))
    async rawAggregate(@Req() request: Request, @Body() body: RawAggregateBody) {
        return aggregateRawSamples(await requirePublicCaller(request), body, this.itemResolver);
    }

    @Get('exports')
    async exports(@Req() request: Request): Promise<ExporterHistoryResponseDTO> {
        const user = await ApiKey.getUserByRequest(request);
        if (!user) {
            throw new UnauthorizedException();
        }

        const exports = await this.exporterService.getExports(user.user_id);
        return {
            statusCode: HttpStatus.OK,
            data: exports.map((hist) => {
                return {
                    export_id: hist.export_id,
                    label: hist.label,
                    format: hist.format,
                    type: hist.type,
                    last_run: hist.last_run,
                    recurrence: hist.recurrence,
                    created: hist.created.toISOString(),
                };
            }),
        };
    }

    /**
     * Run the export
     * @returns output of export
     */
    @Get('export/:export_id')
    async export(@Req() request: Request, @Res() res: Response, @Param('export_id') export_id?: string) {
        const user = await ApiKey.getUserByRequest(request);
        if (!user) {
            throw new UnauthorizedException();
        }

        if (!await this.exporterService.checkExportOwner(export_id, user.user_id)) {
            throw new ForbiddenException();
        }

        const detail = await this.exporterService.getExport(export_id);
        if (!detail) {
            throw new HttpException(
                {
                    statusCode: HttpStatus.BAD_REQUEST,
                    message: 'Export not found',
                    error: 'Export not found',
                },
                HttpStatus.BAD_REQUEST
            );
        }

        const technology = detail.hw_type
            ? detail.hw_type
            : detail.class
                ? detail.class
                : undefined;

        if (technology && !(await License.checkTechnology(technology, true))) {
            throw new XormonException("You do not have an active API license for the given technology", HttpStatus.PAYMENT_REQUIRED);
        }

        let items: Item[] = undefined;
        if (detail.item_group_id) {
            items = await ItemGroupWrapper.getItems(detail.item_group_id, 'export');
        } else if (detail.custom_group_id) {
            items = await CustomGroupWrapper.getItems(detail.custom_group_id);
        }

        switch (detail.type) {
            case EXPORT_TYPE.timeseries: {
                const data = detail.data as ExportTimeseriesRequestDTO;

                if (detail.recurrence) {
                    const interval = Exporter.getTimeseriesInterval(data, detail.recurrence.freq);
                    if (interval.start && interval.end) {
                        data.start = interval.start;
                        data.end = interval.end;
                    }
                }

                await this.exporterService.saveUsedTime(export_id);
                return await this.timeseries(
                    request,
                    res, {
                        ...detail.data,
                        format: detail.format,
                        uuids: items ? items.map(item => item.item_id) : []
                    } as PublicExportTimeseriesRequestDTO);
            }
            case EXPORT_TYPE.mapping: {
                await this.exporterService.saveUsedTime(export_id);

                return await this.mapping(request, res, {
                    ...detail,
                    uuids: items ? items.map(item => item.item_id) : undefined
                });
            }
            case EXPORT_TYPE.configuration: {
                await this.exporterService.saveUsedTime(export_id);

                return await this.configuration(request, res, {
                    properties: (detail.data as ExportConfigurationRequestDTO).properties,
                    uuids: items ? items.map(item => item.item_id) : undefined
                });
            }
        }

        throw new HttpException(
            {
                statusCode: HttpStatus.BAD_REQUEST,
                message: 'bad request',
                error: 'bad request',
            },
            HttpStatus.BAD_REQUEST
        );
    }

    @Post('dashboard_graph')
    async dashboardGraph(@Res() res: Response, @Req() request: Request, @Body() body: PublicExportDashboardGraphRequestDTO) {

        let dashboardItem: Partial<DashboardItem> | null;
        let dashboardGraph: Partial<DashboardPageItem> | null;
        if (body.dashboard_graph_id || body.dashboard_item_id) {
            dashboardItem = await getDataSource().getRepository(DashboardItem).findOne({
                where: {
                    dashboard_item_id: body.dashboard_graph_id || body.dashboard_item_id
                }, relations: {
                    _page_item: true
                }
            });
        } else if ((body.tab || body.tabId) && body.url && body.interval) {
            dashboardGraph = {
                tab: body.tab,
                tabId: body.tabId ?? undefined,
                subtab: body.subtab ?? undefined,
                url: body.url,
                interval: body.interval
            };
        }

        if (!dashboardItem && !dashboardGraph) {
            throw new NotFoundException();
        }

        const graphInterval = dashboardItem ? dashboardItem._page_item?.interval : dashboardGraph.interval;

        const d = new Date();
        let start: number = Date.now() / 1000 - (60 * 60 * 24);
        let interval: 5 | 1 | 20 | 60 | 360 | 1440 = 5;
        switch (graphInterval) {
            case 'day':
                interval = 5;
                d.setDate(d.getDate() - 1);
                start = start = d.getTime() / 1000;
                break;
            case 'week':
                interval = 20; // new week interval
                d.setDate(d.getDate() - 7);
                start = start = d.getTime() / 1000;
                break;
            case 'month':
                interval = 360;
                d.setDate(d.getDate() - 30);
                start = start = d.getTime() / 1000;
                break;
            case 'year':
                interval = 1440;
                d.setDate(d.getDate() - 365);
                start = start = d.getTime() / 1000;
                break;
        }

        const fourGraphBox = await DashboardWrapper.getGraph(dashboardItem, request, undefined, undefined, dashboardGraph);
        if (fourGraphBox && fourGraphBox.metrics[0]?.metric) {
            let aggregateItems: 'sum' | 'avg' = undefined;
            if (fourGraphBox.metrics.find(metric => metric.aggregate === 'sum')) {
                aggregateItems = 'sum';
            } else if (fourGraphBox.metrics.find(metric => metric.aggregate === 'avg')) {
                aggregateItems = 'avg';
            }

            return this.timeseries(request, res, {
                start: start,
                end: Date.now() / 1000,
                uuids: fourGraphBox.uuids,
                metric: fourGraphBox.metrics.map(metric => metric.metric),
                format: 'csv',
                overrideInterval: interval
            }, aggregateItems);
        }

        throw new NotFoundException();
    }

    @Post('capacity_table')
    async capacityTable(@Req() request: Request, @Body() body: PublicExportCapacityTableRequestDTO) {
        const table = await Grafana.getCapacityTableFromUrl(request, body.url, body.tab, body.subtab, body.id, body.tabId);

        let csv = table.header.map(h => h.value.replace("\n", "")).join(';');
        for (const row of table.rows) {
            csv += '\n';
            csv += row.map(r => r.value).join(';');
        }

        return csv;
    }

    @Post('alerting_table')
    async alertingTable(@Req() request: Request, @Body() body: PublicExportCapacityTableRequestDTO) {
        const table = await Grafana.getAlertingTable(true, body.guid);

        let csv = table.header.map(h => h.value.replace("\n", "")).join(';');
        for (const row of table.rows) {
            csv += '\n';
            csv += row.map(r => r.value).join(';');
        }

        return csv;
    }

    /**
     * Export timeseries data
     */
    @Post('timeseries')
    @UsePipes(new JoiValidationPipe(Joi.object({
        start: Joi.number().required(),
        end: Joi.number().required(),
        uuids: Joi.array().items(Joi.string(), Joi.number()).required(),
        metric: Joi.array().items(Joi.string()).required(),
        format: Joi.string().optional(),
        overrideInterval: Joi.number().optional(),
        output_unit: Joi.string().min(1).optional(),
        metricFilter: Joi.object({
            metric: Joi.string().optional(),
            operator: Joi.string().valid('gt', 'lt', 'ge', 'le', 'eq').required(),
            value: Joi.number().required(),
            any: Joi.boolean().optional(),
        }).optional(),
    })))
    async timeseries(
        @Req() req: Request,
        @Res() res: Response,
        @Body() request: PublicExportTimeseriesRequestDTO,
        aggregateItems: 'sum' | 'avg' = undefined
    ) {
        // this endpoint always answers in the metric's own unit, so output_unit can't be honored
        if (request.output_unit) {
            throw new HttpException(
                {
                    statusCode: HttpStatus.BAD_REQUEST,
                    message: "output_unit is read by POST exporter/timeseries/aggregate with a scope body, whose rows carry unit and unit_shortcut; this door answers series in the metric's own unit",
                    error: 'bad request',
                },
                HttpStatus.BAD_REQUEST
            );
        }

        if (!Exporter.isValid(request)) {
            throw new HttpException(
                {
                    statusCode: HttpStatus.BAD_REQUEST,
                    message: 'filter is missing',
                    error: 'bad request',
                },
                HttpStatus.BAD_REQUEST
            );
        }

        const user = await ApiKey.getUserByRequest(req, true);
        const filteredUuids = await ACLCheck.filter(user.groups.map(group => group.group_id), request.uuids);

        const items = await getDataSource().getRepository(ObjectItem).find({
            where: {
                item_id: In(filteredUuids)
            }, relations: {
                hw_type_entity: true
            }
        });

        let technologies: string[] = [];
        for (const item of items) {
            let technology = ['san', 'storage'].includes(item.hw_type_entity?.class)
                ? item.hw_type_entity?.class
                : item.hw_type;
            if (!technologies.includes(technology)) {
                technologies.push(technology);
            }
        }

        for (const technology of technologies) {
            if (!(await License.checkTechnology(technology, true))) {
                throw new XormonException("You do not have an active API license for the given technology", HttpStatus.PAYMENT_REQUIRED);
            }
        }

        const exportData = await Exporter.timeseries(request);
        if (!exportData || (exportData.items.length === 0 && !exportData.filtered)) {
            throw new HttpException(
                {
                    statusCode: HttpStatus.BAD_REQUEST,
                    message: 'no items found',
                    error: 'bad request',
                },
                HttpStatus.BAD_REQUEST
            );
        }

        const formatter = new ExporterFormatter(exportData);
        formatter.setStartEnd({ start: request.start, end: request.end });
        // a JSON row ends with its object's UI page, read once for the answer; a series summed over the items has none
        const display = (!request.format || request.format === 'json') && !aggregateItems
            ? await PublicObjectDisplay.for(exportData.items)
            : null;
        return await formatter.exportTimeseriesToResponse(request.format ? request.format : 'json', res, undefined, aggregateItems,
            display ? (item) => ({ ui_path: pageOf(display, item) }) : undefined);
    }

    /**
     * Export configuration data
     */
    @Post('configuration')
    @UsePipes(new JoiValidationPipe(CONFIGURATION_BODY_SCHEMA))
    async configuration(@Req() request: Request, @Res() res: Response, @Body() exportRequest: PublicConfigurationRequestDTO) {
        if (exportRequest.uuids) {
            const user = await ApiKey.getUserByRequest(request, true);
            exportRequest.uuids = await ACLCheck.filter(user.groups.map(group => group.group_id), exportRequest.uuids);
        }

        if (!ConfigurationPublicService.isTypedRequest(exportRequest)) {
            return this.configurationLegacy(request, res, exportRequest);
        }

        const caller = await requirePublicCaller(request);
        const items = await this.configurationPublicService.resolveItems(caller, exportRequest);
        await this.assertTechnologyLicences(items.map(item => ({ hw_type: item.hw_type, class: item.class })));

        if (exportRequest.format && exportRequest.format !== 'json') {
            const filtered = await this.configurationPublicService.filterItems(items, exportRequest);
            const data = await Exporter.configuration({
                uuids: filtered.map(item => item.item_id),
                properties: Array.isArray(exportRequest.properties) ? exportRequest.properties : undefined,
            }, request, exportRequest.format, res);
            if (exportRequest.format !== 'xlsx') {
                res.send(data);
            }
            return;
        }

        res.send(await this.configurationPublicService.typedRows(items, exportRequest, caller));
    }

    private async configurationLegacy(request: Request, res: Response, exportRequest: PublicConfigurationRequestDTO) {
        const items = await getDataSource().getRepository(ObjectItem).find({
            where: {
                item_id: In(exportRequest.uuids)
            }, relations: {
                hw_type_entity: true
            }
        });

        await this.assertTechnologyLicences(items.map(item => ({ hw_type: item.hw_type, class: item.hw_type_entity?.class })));

        const data = await Exporter.configuration({
            ...exportRequest,
            properties: Array.isArray(exportRequest.properties) ? exportRequest.properties : undefined,
        }, request, exportRequest.format, res);
        if (exportRequest.format !== 'xlsx') {
            res.send(data);
        }
    }

    private async assertTechnologyLicences(items: { hw_type: string; class?: string; }[]): Promise<void> {
        let technologies: string[] = [];
        for (const item of items) {
            let technology = ['san', 'storage'].includes(item.class)
                ? item.class
                : item.hw_type;
            if (!technologies.includes(technology)) {
                technologies.push(technology);
            }
        }

        for (const technology of technologies) {
            if (!(await License.checkTechnology(technology, true))) {
                throw new XormonException("You do not have an active API license for the given technology", HttpStatus.PAYMENT_REQUIRED);
            }
        }
    }

    @Get('topology/types')
    async topologyTypes(
        @Req() request: Request,
        @Query(new JoiValidationPipe(Joi.object({
            class: Joi.string().required(),
            hw_type: Joi.string().optional(),
            subsystem: Joi.string().optional(),
        }))) query: { class: string; hw_type?: string; subsystem?: string; },
    ) {
        const caller = await requirePublicCaller(request);
        const subject = await this.itemResolver.validateSubject({
            class: query.class,
            hw_type: query.hw_type,
            subsystem: query.subsystem,
        });

        if (subject.hw_type) {
            const technology = ['san', 'storage'].includes(subject.class || '')
                ? subject.class
                : subject.hw_type;
            if (technology && !(await License.checkTechnology(technology, true))) {
                throw new XormonException("You do not have an active API license for the given technology", HttpStatus.PAYMENT_REQUIRED);
            }
        }

        const topologies = subject.class === 'storage' && subject.subsystem === 'volume'
            ? Storage.defaultVolumeTopologies
            : topologiesForSubject(
                (className, hwType, subsystem) => MetricsWrapper.getTopologies(className as ClassKey, hwType, subsystem) as TopologyCatalog,
                subject.class as string, subject.hw_type, subject.subsystem);

        // the class's own topology page draws maps the catalog does not name (LAN, FortiGate, each SAN fabric)
        const rows = await topologyTypeRows(topologyTypesFromCatalog(topologies as TopologyCatalog), subject, (className) =>
            classPageMaps(className, {
                definition: (name) => MetricsWrapper.getFullClassDefinition(name as ClassKey),
                page: (handler, pageType) => new MenuHandler(handler, request).getPage(pageType, null),
                tab: (handler, pageType, itemId, tab) => new MenuHandler(handler, request).getTab(pageType, itemId, tab),
                visible: (itemIds) => ACLCheck.filterItems(caller.group_ids, itemIds),
            }),
            Object.keys(MetricsWrapper.getTopologies(subject.class as ClassKey) ?? {}));
        return {
            statusCode: HttpStatus.OK,
            data: rows,
        };
    }

    /**
     * Export topology data
     */
    @Post('topology')
    @UsePipes(new JoiValidationPipe(Joi.object({
        type: Joi.string().required(),
        item_id: Joi.string().optional(),
        row_item_id: Joi.string().min(1).optional(),
        name: Joi.string().min(1).optional(),
        hw_type: Joi.string().optional(),
        properties: Joi.object().pattern(Joi.string(), Joi.array().items(Joi.string())).optional(),
        requireConnection: Joi.boolean().optional(),
        includeItemIds: Joi.boolean().optional(),
        // true: adds a nodes map describing every object the rows reference by id
        nodes: Joi.boolean().optional(),
        format: Joi.string().optional()
    }).oxor('item_id', 'name').custom((body, helpers) => {
        if ((body.row_item_id || body.nodes) && body.format && body.format !== 'json') return helpers.error('any.invalid');
        return body;
    })))
    async topology(@Req() request: Request, @Res() res: Response, @Body() exportRequest: PublicExportTopologyRequestDTO & { nodes?: boolean; }) {
        let technology: string;
        const withNodes = exportRequest.nodes === true;
        // The nodes are read from the id columns, so a request for them gets those columns and JSON.
        if (withNodes) {
            exportRequest.includeItemIds = true;
            exportRequest.format = "json";
        }
        if (exportRequest.row_item_id) {
            const caller = await requirePublicCaller(request);
            await this.itemResolver.requireVisibleByIds(caller, [exportRequest.row_item_id]);
            exportRequest.includeItemIds = true;
            exportRequest.format = "json";
        }

        if (exportRequest.name) {
            const caller = await requirePublicCaller(request);
            const [item] = await this.itemResolver.resolveNames(caller, [exportRequest.name],
                exportRequest.hw_type ? { hw_type: exportRequest.hw_type } : undefined);
            exportRequest.item_id = item.item_id;
        }

        if (exportRequest.item_id) {
            const item = await getDataSource().getRepository(ObjectItem).findOne({
                where: {
                    item_id: exportRequest.item_id
                }, relations: {
                    hw_type_entity: true
                }
            });

            if (!item) {
                throw new NotFoundException();
            }

            technology = ['san', 'storage'].includes(item.hw_type_entity?.class)
                ? item.hw_type_entity?.class
                : item.hw_type;
        } else if (exportRequest.hw_type) {
            technology = exportRequest.hw_type;
        }

        if (technology && !(await License.checkTechnology(technology, true))) {
            throw new XormonException("You do not have an active API license for the given technology", HttpStatus.PAYMENT_REQUIRED);
        }

        const data = await Exporter.topology(exportRequest, request, exportRequest.format, res);
        if (exportRequest.format !== 'xlsx') {
            const rows = exportRequest.row_item_id ? topologyRowsForItem(data, exportRequest.row_item_id) : data;
            if (withNodes) {
                const caller = await requirePublicCaller(request);
                res.send(await topologyWithNodes(rows, caller.group_ids));
                return;
            }
            res.send(rows);
        }
    }

    /**
     * Export mapping data
     */
    @Post('mapping')
    @UsePipes(new JoiValidationPipe(Joi.object({
        uuids: Joi.array().items(Joi.string(), Joi.number()).required(),
        format: Joi.string().optional()
    })))
    async mapping(@Req() request: Request, @Res() res: Response, @Body() exportRequest: PublicExportMappingRequestDTO) {
        const items = await getDataSource().getRepository(ObjectItem).find({
            where: {
                item_id: In(exportRequest.uuids)
            }, relations: {
                hw_type_entity: true
            }
        });

        let technologies: string[] = [];
        for (const item of items) {
            let technology = ['san', 'storage'].includes(item.hw_type_entity?.class)
                ? item.hw_type_entity?.class
                : item.hw_type;
            if (!technologies.includes(technology)) {
                technologies.push(technology);
            }
        }

        for (const technology of technologies) {
            if (!(await License.checkTechnology(technology, true))) {
                throw new XormonException("You do not have an active API license for the given technology", HttpStatus.PAYMENT_REQUIRED);
            }
        }

        const data = await Exporter.mapping(exportRequest, request, exportRequest.format, res);
        if (exportRequest.format !== 'xlsx') {
            res.send(data);
        }
    }

    /**
     * Export capacity data
     */
    @Post('capacity')
    @UsePipes(new JoiValidationPipe(Joi.object({
        uuids: Joi.array().items(Joi.string(), Joi.number()).optional(),
        names: Joi.array().items(Joi.string().min(1)).optional(),
        subject: Joi.object({
            class: Joi.string().optional(),
            hw_type: Joi.string().optional(),
            subsystem: Joi.string().optional(),
        }).min(1).optional(),
        subsystem: Joi.string().optional(),
        includeLogical: Joi.boolean().optional(),
        format: Joi.string().optional(),
        include_analyzer_state: Joi.boolean().optional().when('format', {
            is: Joi.valid('csv', 'xlsx'),
            then: Joi.forbidden().messages({ 'any.unknown': 'include_analyzer_state belongs to the json export only' }),
        }),
    })))
    async capacity(@Req() request: Request, @Res() res: Response, @Body() exportRequest: PublicCapacityRequestDTO) {
        let items: ObjectItem[];
        if ((exportRequest.names && exportRequest.names.length) || exportRequest.subject) {
            const caller = await requirePublicCaller(request);
            const resolved = await this.configurationPublicService.resolveItems(caller, {
                uuids: exportRequest.uuids,
                names: exportRequest.names,
                subject: exportRequest.subject,
            });
            items = resolved.length
                ? await getDataSource().getRepository(ObjectItem).find({
                    where: { item_id: In(resolved.map((item) => item.item_id)) },
                    relations: { hw_type_entity: true },
                })
                : [];
        } else {
            items = await getDataSource().getRepository(ObjectItem).find({
                where: {
                    item_id: exportRequest.uuids ? In(exportRequest.uuids) : undefined,
                    subsystem: exportRequest.subsystem ? exportRequest.subsystem : undefined
                }, relations: {
                    hw_type_entity: true
                }
            });
        }

        const licensedTechnologies: { [technology: string]: boolean; } = {};
        const licensedItemIds: Set<string> = new Set();
        for (const item of items) {
            let technology = ['san', 'storage'].includes(item.hw_type_entity?.class)
                ? item.hw_type_entity?.class
                : item.hw_type;
            if (licensedTechnologies[technology] === undefined) {
                licensedTechnologies[technology] = await License.checkTechnology(technology, true);
            }
            if (licensedTechnologies[technology]) {
                licensedItemIds.add(item.item_id);
            }
        }

        if (!exportRequest.uuids) {
            const allItemsCount = items.length;
            items = items.filter(item => licensedItemIds.has(item.item_id));
            if (allItemsCount > 0 && items.length === 0) {
                throw new XormonException("You do not have an active API license for the given technology", HttpStatus.PAYMENT_REQUIRED);
            }
        } else if (Object.values(licensedTechnologies).includes(false)) {
            throw new XormonException("You do not have an active API license for the given technology", HttpStatus.PAYMENT_REQUIRED);
        }

        const data = await Exporter.capacity(exportRequest, request, exportRequest.format, res, items);
        if (exportRequest.format === 'xlsx') {
            // the workbook was already streamed into the response
            return;
        }
        if (exportRequest.format === 'csv') {
            res.send(data);
            return;
        }

        const rows = Array.isArray(data) ? data : [];
        const analyzerActive = await Prediction.isAnalyzerActive();
        if (analyzerActive) {
            for (const row of rows) {
                const values: Record<string, unknown> = row.data || (row.data = {});
                if (values['days_to_90%'] == null && values['days_to_100%'] == null) {
                    values['days_to_90%'] = null;
                    values['days_to_100%'] = null;
                    values.days_reason = (values.capacity_total == null || values.capacity_total === '')
                        ? 'no_total'
                        : 'analyzer_empty';
                }
            }
        }

        // each row ends with its object's UI page, read once for the answer
        const byId = new Map(items.map((item) => [item.item_id, item]));
        const objects = rows.map((row) => byId.get(row.item_id));
        const display = rows.length ? await PublicObjectDisplay.for(objects) : null;
        rows.forEach((row, index) => {
            row.ui_path = display ? pageOf(display, objects[index]) : null;
        });

        res.send(exportRequest.include_analyzer_state ? { analyzer_active: analyzerActive, items: rows } : data);
    }

    @Post('timeseries/distribution')
    @UsePipes(new JoiValidationPipe(DISTRIBUTION_BODY_SCHEMA))
    async valueDistribution(@Res() res: Response, @Req() httpRequest: Request,
        @Body() request: PublicAggregateRequestDTO & { bins?: number; }) {
        const caller = await requirePublicCaller(httpRequest);
        const { bins = 10, ...aggregate } = request;
        const data = await this.aggregateScopePublicService.aggregate(caller, aggregate, httpRequest);
        data.metadata.aggregation = { per_item: aggregate.values, set: null };
        // sent here, so nothing is returned for Nest's serializer to walk
        res.send(distribution(data, bins));
    }

    /**
     * One value per item over a window, or a comparison of two windows.
     */
    @Post('timeseries/aggregate')
    @UsePipes(new JoiValidationPipe(AGGREGATE_BODY_SCHEMA))
    async avgMaxLastValues(@Res() res: Response, @Req() httpRequest: Request, @Body() request: PublicAggregateRequestDTO) {
        if (request.uuids) {
            const user = await ApiKey.getUserByRequest(httpRequest, true);
            request.uuids = await ACLCheck.filter(user.groups.map(group => group.group_id), request.uuids);
        }

        if (AggregateScopePublicService.isFamilyRequest(request)) {
            const caller = await requirePublicCaller(httpRequest);
            res.send(await this.aggregateScopePublicService.aggregate(caller, request, httpRequest));
            return;
        }

        if (request.metricFilter?.unit) {
            throw new HttpException(
                {
                    statusCode: HttpStatus.BAD_REQUEST,
                    message: "metricFilter.unit belongs to the scope + metric_family body; with uuids and metric the value is in the metric's base unit",
                    error: 'bad request',
                },
                HttpStatus.BAD_REQUEST
            );
        }

        if (!request.values) {
            throw new HttpException(
                {
                    statusCode: HttpStatus.BAD_REQUEST,
                    message: 'aggregate type is missing',
                    error: 'bad request',
                },
                HttpStatus.BAD_REQUEST
            );
        }

        if (!request.start && !request.end && !request.valuesInterval) {
            throw new HttpException(
                {
                    statusCode: HttpStatus.BAD_REQUEST,
                    message: 'specify either start/end or valuesInterval',
                    error: 'bad request',
                },
                HttpStatus.BAD_REQUEST
            );
        }

        const metric = request.metric;
        if (!metric?.length) {
            throw new HttpException(
                {
                    statusCode: HttpStatus.BAD_REQUEST,
                    message: 'no metrics',
                    error: 'bad request',
                },
                HttpStatus.BAD_REQUEST
            );
        }

        if (request.valuesInterval) {
            switch (request.valuesInterval) {
                case ExporterValuesInterval.HOUR:
                    request.start = Date.now() - ExporterValuesIntervalMap[ExporterValuesInterval.HOUR];
                    break;
                case ExporterValuesInterval.DAY:
                    request.start = Date.now() - ExporterValuesIntervalMap[ExporterValuesInterval.DAY];
                    break;
                case ExporterValuesInterval.WEEK:
                    request.start = Date.now() - ExporterValuesIntervalMap[ExporterValuesInterval.WEEK];
                    break;
                case ExporterValuesInterval.MONTH:
                    request.start = Date.now() - ExporterValuesIntervalMap[ExporterValuesInterval.MONTH];
                    break;
                case ExporterValuesInterval.YEAR:
                    request.start = Date.now() - ExporterValuesIntervalMap[ExporterValuesInterval.YEAR];
                    break;
            }
            request.end = Date.now();
        }

        return await this.timeseries(httpRequest, res, {
            ...request,
            metric,
            start: Math.floor(request.start / 1000),
            end: Math.floor(request.end / 1000),
        });
    }

    @Get('v1/props/:hw_type/:subsystem')
    async getConfigurationProperties(
        @Param('hw_type') hwType: string,
        @Param('subsystem') subsystem: string,
        @Query('typed') typed?: string,
    ): Promise<PropsResponseDTO> {
        const properties = await MetricsWrapper.getConfigurationFindClass(hwType, subsystem);
        const props: Property[] = toPublicPropertyList(properties, isTypedFlag(typed));

        return {
            statusCode: HttpStatus.OK,
            data: props
        };
    }
}
