import { Body, Controller, ForbiddenException, Get, HttpException, HttpStatus, NotFoundException, Param, Post, Query, Req, Res, UnauthorizedException, UsePipes } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { EXPORT_TYPE, ExporterValuesInterval, ExporterValuesIntervalMap } from "@xormon/common/constants/exporter.constants";
import { ExportConfigurationRequestDTO, ExportTimeseriesRequestDTO, ExporterHistoryResponseDTO, PublicExportCapacityRequestDTO, PublicExportCapacityTableRequestDTO, PublicExportConfigurationRequestDTO, PublicExportDashboardGraphRequestDTO, PublicExportMappingRequestDTO, PublicExportTimeseriesAggregateRequestDTO, PublicExportTimeseriesRequestDTO } from "@xormon/common/exporter.dto";
import { JoiValidationPipe } from "@xormon/pipe/joiValidation.pipe";
import { Exporter } from "@xormon/service/exporter/Exporter";
import { ExporterFormatter } from "@xormon/service/exporter/ExporterFormatter";
import { ExporterService } from "@xormon/service/exporter/exporter.service";
import { Request, Response } from 'express';
import * as Joi from 'joi';
import { ApiKey } from "../ApiKey";
import { Item, Property, PropsResponseDTO } from "@xormon/common/architecture.dto";
import { ItemGroupWrapper } from "@xormon/service/custom_group/ItemGroupWrapper";
import { CustomGroupWrapper } from "@xormon/service/custom_group/CustomGroupWrapper";
import { License } from "@xormon/config/License";
import { XormonException } from "@xormon/exception/xormon.exception";
import { getDataSource } from "@xormon/config/dataSource";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { In } from "typeorm";
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { DashboardItem } from "@xormon/entity/dashboardItem.entity";
import { DashboardWrapper } from "@xormon/service/dashboard/DashboardWrapper";
import { Grafana } from "@xormon/service/dashboard/Grafana";
import { Settings } from '@xormon/service/configuration/Settings';
import { User } from "../../users/User";
import { DashboardPageItem } from "../../../entity/dashboardPageItem.entity";

@ApiTags('PublicExporter')
@Controller('api/public/v1/exporter')
export class ExporterPublicController {
    constructor(private readonly exporterService: ExporterService) { }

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

            return this.timeseries(res, {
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
        overrideInterval: Joi.number().optional()
    })))
    async timeseries(@Res() res: Response, @Body() request: PublicExportTimeseriesRequestDTO, aggregateItems: 'sum' | 'avg' = undefined) {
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

        const items = await getDataSource().getRepository(ObjectItem).find({
            where: {
                item_id: In(request.uuids)
            }, relations: {
                hw_type_entity: true
            }
        });

        let technologies: string[] = [];
        for (const item of items) {
            let technology = ['san', 'storage'].includes(item.hw_type_entity.class)
                ? item.hw_type_entity.class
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
        if (!exportData || exportData.items.length === 0) {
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
        return await formatter.exportTimeseriesToResponse(request.format ? request.format : 'json', res, undefined, aggregateItems);
    }

    /**
     * Export configuration data
     */
    @Post('configuration')
    @UsePipes(new JoiValidationPipe(Joi.object({
        uuids: Joi.array().items(Joi.string(), Joi.number()).required(),
        properties: Joi.array().items(Joi.string()),
        format: Joi.string().optional()
    })))
    async configuration(@Req() request: Request, @Res() res: Response, @Body() exportRequest: PublicExportConfigurationRequestDTO) {

        const items = await getDataSource().getRepository(ObjectItem).find({
            where: {
                item_id: In(exportRequest.uuids)
            }, relations: {
                hw_type_entity: true
            }
        });

        let technologies: string[] = [];
        for (const item of items) {
            let technology = ['san', 'storage'].includes(item.hw_type_entity.class)
                ? item.hw_type_entity.class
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

        const data = await Exporter.configuration(exportRequest, request, exportRequest.format, res);
        if (exportRequest.format !== 'xlsx') {
            res.send(data);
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
            let technology = ['san', 'storage'].includes(item.hw_type_entity.class)
                ? item.hw_type_entity.class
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
        subsystem: Joi.string().optional(),
        format: Joi.string().optional()
    })))
    async capacity(@Req() request: Request, @Res() res: Response, @Body() exportRequest: PublicExportCapacityRequestDTO) {

        const items = await getDataSource().getRepository(ObjectItem).find({
            where: {
                item_id: exportRequest.uuids ? In(exportRequest.uuids) : undefined,
                subsystem: exportRequest.subsystem ? exportRequest.subsystem : undefined
            }, relations: {
                hw_type_entity: true
            }
        });

        let technologies: string[] = [];
        for (const item of items) {
            let technology = ['san', 'storage'].includes(item.hw_type_entity.class)
                ? item.hw_type_entity.class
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

        const data = await Exporter.capacity(exportRequest, request, exportRequest.format, res, items);
        if (exportRequest.format !== 'xlsx') {
            res.send(data);
        }
    }

    @Post('timeseries/aggregate')
    @UsePipes(new JoiValidationPipe(Joi.object({
        start: Joi.number().optional(),
        end: Joi.number().optional(),
        uuids: Joi.array().items(Joi.string(), Joi.number()).required(),
        values: Joi.string().valid('avg', 'max', "last").required(),
        metric: Joi.array().items(Joi.string()).required(),
        format: Joi.string().optional(),
        valuesInterval: Joi.string().valid('lastHour', 'lastDay', 'lastWeek', 'lastMonth', 'lastYear').optional(),
    })))
    async avgMaxLastValues(@Res() res: Response, @Body() request: PublicExportTimeseriesAggregateRequestDTO) {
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

        if (!request.metric?.length) {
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

        return await this.timeseries(res, {
            ...request,
            start: Math.floor(request.start / 1000),
            end: Math.floor(request.end / 1000),
        });
    }

    @Get('v1/props/:hw_type/:subsystem')
    async getConfigurationProperties(
        @Param('hw_type') hwType: string,
        @Param('subsystem') subsystem: string,
    ): Promise<PropsResponseDTO> {
        let props: Property[] = [];
        const properties = await MetricsWrapper.getConfigurationFindClass(hwType, subsystem);
        for (const propertyKey in properties) {
            props.push({
                property_name: propertyKey,
                label: properties[propertyKey] && properties[propertyKey].label ? properties[propertyKey].label : propertyKey
            });
        }

        return {
            statusCode: HttpStatus.OK,
            data: props
        };
    }
}