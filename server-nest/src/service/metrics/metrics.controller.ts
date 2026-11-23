import { Body, Controller, Get, HttpCode, HttpException, HttpStatus, Param, ParseIntPipe, Post, Query, Req, Res, UseInterceptors, UseGuards } from '@nestjs/common';
import { UserModifyGuard } from '@xormon/guard/userModify.guard';
import { ApiBearerAuth, ApiBody, ApiHeader, ApiTags } from '@nestjs/swagger';
import { ArrayResponseDTO, BasicResponseDTO } from '@dto/basicResponse.dto';
import { DELETED_ITEMS, TIMESERIES_TOP_ORDER } from '@const/timeseriesRequest.contants';
import { SubsystemMetrics, SubsystemMetricsResponseDTO } from '@dto/subsystemMetricsResponse.dto';
import { PredictionRequestDTO, TimeseriesRequestDTO, TimeseriesRequestParams, TimeseriesTopOrder } from '@dto/timeseriesRequest.dto';
import { ItemParent, PredictionDTO, PredictionModel, PredictionResponseDTO, TimeseriesDTO, TimeseriesItem, TimeseriesResponseDTO } from '@dto/timeseriesResponse.dto';
import { MetricsBodyDTO } from '@xormon/dto/metricsBody.dto';
import { URL } from '@xormon/service/menu/menu/URL';
import { Request, Response } from 'express';
import rawbody from 'raw-body';
import { Color } from '@const/color.constants';
import { ClassKey } from "@const/class.constants";;;
import { Metric, MetricSimpleItem, ParentType } from './Metric';
import { MetricsHelper } from './MetricsHelper';
import { MetricsTransform } from './MetricsTransform';
import { IMetricItem, MetricsWrapper } from './MetricsWrapper';
import { MetricsService } from './metrics.service';
import { TimeseriesInterceptor } from '@xormon/interceptor/timeserie.interceptor';
import { UuidRequestInterceptor } from '@xormon/interceptor/uuidRequest.interceptor';
import { Prediction, command, frequency } from './Prediction';
import { User } from '../users/User';
import { Settings } from '../configuration/Settings';
import { PerformanceBuilder } from './PerformanceBuilder';
import { ACLCheck } from '../acl/ACLCheck';

export interface MetricItems {
  [key: string]: {
    metadata: {};
    timeseries: (number | string)[];
  };
}

@ApiTags('Metrics')
@ApiBearerAuth()
@Controller('api/metrics')
export class MetricsController {
  constructor(private readonly metricsService: MetricsService) { }

  /** stores metrics data from JSON format */
  @ApiBody({
    schema: {
      type: 'object',
      example: {
        'f6969d67-453d-4337-970c-ccc72f5d8c43': {
          '1618822147': {
            cpu: '1.76',
            mem_free: '2.56',
            mem_used: '5.44',
          },
        },
      },
    },
  })
  @Post('v1/data/store')
  @UseGuards(UserModifyGuard)
  async saveMetrics(
    @Res({ passthrough: true }) res: Response,
    @Body() data,
    @Query('hw_type') hw_type?: string,
    @Query('subsystem') subsystem?: string
  ): Promise<BasicResponseDTO> {
    var metrics = [];

    //for each item
    for (var item in data) {
      //for each time in item
      for (var time in data[item]) {
        let datetime = new Date(parseInt(time) * 1000).toISOString();
        for (const metric of data[item][time]) {
          if (!data[item][time][time][metric] || data[item][time][metric].length == 0) {
            delete data[item][time][metric];
          }
        }

        let metric: MetricsBodyDTO = {
          time: datetime,
          item_id: item,
          data: data[item][time],
        };

        metrics.push(metric);
      }
    }

    let inserted = 0;
    if (hw_type && subsystem) {
      inserted = await this.metricsService.saveMetrics(metrics, hw_type, subsystem);
    } else {
      inserted = await this.metricsService.saveMetrics(metrics);
    }

    res.status(HttpStatus.CREATED);
    return {
      statusCode: HttpStatus.CREATED,
      message: 'saved ' + inserted + ' rows',
    };
  }

  /** stores metrics data from JSON format */
  @ApiBody({
    schema: {
      type: 'object',
      example: {
        'f6969d67-453d-4337-970c-ccc72f5d8c43': {
          '1618822147': {
            cpu: '1.76',
            mem_free: '2.56',
            mem_used: '5.44',
          },
        },
      },
    },
  })
  @Post('v3/data/store')
  @UseGuards(UserModifyGuard)
  async saveMetrics2(@Res({ passthrough: true }) res: Response, @Body() data): Promise<BasicResponseDTO> {
    let metrics = [];
    let inserted = 0;

    //console.log(data);

    //for each item
    for (const hwType in data) {
      for (const subsystem in data[hwType]) {
        for (const item_id in data[hwType][subsystem]) {
          for (const time in data[hwType][subsystem][item_id]) {
            for (const metric in data[hwType][subsystem][item_id][time]) {
              if (
                data[hwType][subsystem][item_id][time][metric] === undefined ||
                data[hwType][subsystem][item_id][time][metric] === null ||
                data[hwType][subsystem][item_id][time][metric].length == 0
              ) {
                delete data[hwType][subsystem][item_id][time][metric];
              }
            }
            let metric: MetricsBodyDTO = {
              time: new Date(parseInt(time) * 1000).toISOString(),
              item_id: item_id,
              data: data[hwType][subsystem][item_id][time],
            };
            metrics.push(metric);
          }
        }
        inserted += await this.metricsService.saveMetrics(metrics, hwType, subsystem);
        metrics = [];
      }
    }

    res.status(HttpStatus.CREATED);
    return {
      statusCode: HttpStatus.CREATED,
      message: 'saved ' + inserted + ' rows',
    };
  }

  /** stores metrics data from CSV format */
  @ApiHeader({ name: 'Content-Type', description: 'text/plain' })
  @Post('v2/data/store')
  @UseGuards(UserModifyGuard)
  async saveMetricsCSV(@Req() req, @Query('hw_type') hw_type?: string, @Query('subsystem') subsystem?: string): Promise<BasicResponseDTO> {
    if (req.readable) {
      let metrics: MetricsBodyDTO[] = [];

      const raw = await rawbody(req);
      //console.log(raw);
      const csv = raw.toString().trim().split('\n');
      const legend = csv[0].split(';');

      for (let i = 1; i < csv.length; i++) {
        if (csv[i].charAt(0) == " ") {
          csv[i] = csv[i].substring(1);
        }
        const sublines = csv[i].split('|');
        if (sublines.length >= 2) {
          const m_line = csv[i].split(';');
          const item_id = m_line[0];
          for (let sub_index = 0; sub_index < sublines.length; sub_index++) {
            const subline = sublines[sub_index];
            const line = subline.split(';');
            const l_offset = sub_index == 0 ? 0 : 1;
            const d_offset = sub_index == 0 ? 1 : 0;
            const datetime = new Date(parseInt(line[d_offset]) * 1000).toISOString();
            let data: MetricSimpleItem = {};
            for (let x = 1 + d_offset; x < line.length; x++) {
              if (!legend[x + l_offset] || legend[x + l_offset].length === 0) {
                continue;
              }
              let value = line[x] && line[x].length >= 1 ? this.metricsService.checkValue(line[x]) : null;
              if (value) {
                data[legend[x + l_offset]] = value;
              }
            }
            if (Object.keys(data).length >= 1) {
              let metric: MetricsBodyDTO = {
                time: datetime,
                item_id: item_id,
                data: data,
              };
              metrics.push(metric);
            }
          }
        } else {
          const line = csv[i].split(';');
          const datetime = new Date(parseInt(line[1]) * 1000).toISOString();
          let data: MetricSimpleItem = {};
          for (let x = 2; x < line.length; x++) {
            if (!legend[x] || legend[x].length === 0) {
              continue;
            }
            let value = line[x] ? this.metricsService.checkValue(line[x]) : null;
            if (value) {
              data[legend[x]] = value;
            }
          }
          if (Object.keys(data).length >= 1) {
            let metric: MetricsBodyDTO = {
              time: datetime,
              item_id: line[0],
              data: data,
            };
            metrics.push(metric);
          }
        }
      }
      //console.log(metrics);
      let inserted = 0;
      if (hw_type && subsystem) {
        inserted = await this.metricsService.saveMetrics(metrics, hw_type, subsystem);
      } else {
        inserted = await this.metricsService.saveMetrics(metrics);
      }
      return {
        statusCode: HttpStatus.CREATED,
        message: 'saved ' + inserted + ' rows',
      };
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  @UseInterceptors(UuidRequestInterceptor)
  @Post('v1/data/prediction')
  async getPrediction(
    @Req() request: Request,
    @Body() predictionRequest: PredictionRequestDTO,
  ): Promise<PredictionResponseDTO> {
    let data: PredictionDTO = {
      metadata: {
        command: predictionRequest.command,
        frequency: predictionRequest.frequency,
        item_id: predictionRequest.item_id,
        metric: predictionRequest.metric
      },
      models: {},
      real: {}
    };

    const handleDays = (days: number, max: number): string | number => {
      if (days >= max) {
        return max === 365 ? '>Year' : '>Month';
      } else {
        return Math.round(days);
      }
    };

    let originalDataInMin: 1 | 5 | 20 | 60 | 360 | 1440;
    switch (predictionRequest.frequency) {
      case '5m':
        originalDataInMin = 5;
        break;
      case '20m':
        originalDataInMin = 20;
        break;
      case '1h':
        originalDataInMin = 60;
        break;
      case '6h':
        originalDataInMin = 360;
        break;
      case '1d':
        originalDataInMin = 1440;
        break;
      default:
        originalDataInMin = 1440;
        break;
    }

    const item = await this.metricsService.getItem(predictionRequest.item_id);

    const predictionData = await Prediction.predict({
      itemId: item.item_id,
      hwType: item.hw_type,
      subsystem: item.subsystem,
      metric: predictionRequest.metric,
      max: predictionRequest.max
    }, predictionRequest.command as command, predictionRequest.frequency as frequency);

    let firstData: number;

    const models = Object.keys(predictionData);
    const isAnyDisplayed = models.find(model => predictionData[model].display === true) !== undefined;

    for (const predictionType in predictionData) {

      if (Prediction.TO_SKIP.includes(predictionType)) {
        continue;
      }

      let timeseries = predictionData[predictionType].prediction;
      //if (timeseries.length >= 1) {
      //  timeseries = Prediction.filterTimeseries(timeseries);
      //}

      const startTime = predictionData[predictionType].start_time;

      if (!firstData || startTime < firstData) {
        firstData = startTime;
      }

      let maxDays = originalDataInMin == 5 ? 31 : 365;
      maxDays = originalDataInMin == 20 ? 31 : maxDays;

      const modelData: PredictionModel = {
        metadata: {
          label: predictionData[predictionType].name
            ? predictionData[predictionType].name
            : predictionType,
          start: startTime,
          end: startTime + ((timeseries.length * originalDataInMin) * 60),
          interval: originalDataInMin,
          //display: Prediction.isDefaultDisplayed(predictionType),
          display: predictionData[predictionType].display !== true
            ? Prediction.isDefaultDisplayed(predictionType, !isAnyDisplayed)
            : true,
          description: predictionData[predictionType].description,
          days_to_100_percent_fill: handleDays(predictionData[predictionType].days_to_100_percent_fill, maxDays),
          days_to_90_percent_fill: predictionRequest.command === 'predict_capacity'
            ? handleDays(predictionData[predictionType].days_to_90_percent_fill, maxDays)
            : undefined,
          days_to_70_percent_fill: predictionRequest.command === 'predict_cpu' || predictionRequest.command === 'predict_vm' || predictionRequest.command === 'predict_memory'
            ? handleDays(predictionData[predictionType].days_to_70_percent_fill, maxDays)
            : undefined,
          slope: predictionData[predictionType].slope,
          std: predictionData[predictionType].std,
          max_dif: predictionData[predictionType].max_dif,
          min_dif: predictionData[predictionType].min_dif
        },
        timeseries: timeseries
      };

      data.models[predictionType] = modelData;
    }

    // original data
    firstData = Date.now() / 1000; // for testing
    const originalMetrics = predictionRequest.other_metrics.concat([predictionRequest.metric]);
    const startTimeOriginal = predictionRequest.interval === 'month'
      ? firstData - (30 * 24 * 60 * 60)
      : firstData - (365 * 24 * 60 * 60);

    const originalData = await this.getMetrics(request, {
      uuid: [predictionRequest.item_id],
      metrics: originalMetrics,
      start: startTimeOriginal,
      end: firstData
    }, undefined, undefined, undefined, undefined, originalDataInMin);

    if (originalData.statusCode === 200) {
      for (const metric in originalData.data.metrics) {
        if (originalData.data.metrics[metric].length === 1) {
          data.real[metric] = originalData.data.metrics[metric][0];
          data.real[metric].metadata.description = data.real[metric].metadata.interval === 5
            ? "5-minute averages"
            : data.real[metric].metadata.interval === 360
              ? "6-hour averages"
              : data.real[metric].metadata.interval === 1440
                ? "Daily averages"
                : null;
        }
      }
    }


    return {
      statusCode: HttpStatus.OK,
      data: data
    };
  }

  /** returns metric data */
  @Post('v1/data/timeseries')
  @UseInterceptors(TimeseriesInterceptor)
  @HttpCode(200)
  async getMetrics(
    @Req() request: Request,
    @Body() timeseriesRequest: TimeseriesRequestDTO,
    @Query('top') top?: TimeseriesRequestParams['top'],
    @Query('order') order?: TimeseriesTopOrder,
    @Query('fixed') fixedUIDs?: TimeseriesRequestParams['fixed'],
    @Query('parent') parent?: TimeseriesRequestParams['parent'],
    @Query('interval', new ParseIntPipe({ optional: true })) overrideInterval?: TimeseriesRequestParams['interval'],
    @Query('deleted') includeDeleted: TimeseriesRequestParams['deleted'] = undefined,
    @Query('skipNull') skipNull: TimeseriesRequestParams['skipNull'] = false
  ): Promise<TimeseriesResponseDTO> {
    let data: TimeseriesDTO = {
      metadata: {
        start: timeseriesRequest.start,
        end: timeseriesRequest.end,
        items: 0,
        deleted: 0,
        others: 0,
        metrics: {}
      },
      metrics: {},
    };

    const user = await User.getUserByRequest(request);
    const settings = await Settings.get({
      keys: [
        'GLOB_SHOW_DELETED_ITEMS',
      ]
    });

    if (includeDeleted === undefined) {
      if (settings.GLOB_SHOW_DELETED_ITEMS && settings.GLOB_SHOW_DELETED_ITEMS == "true") {
        includeDeleted = DELETED_ITEMS.compact;
      } else {
        includeDeleted = DELETED_ITEMS.hide;
      }
    }

    // custom source, not item based (ACL skipped in TimeseriesInterceptor)
    if (timeseriesRequest.custom?.netflow) {
      return {
        statusCode: HttpStatus.OK,
        data: await new PerformanceBuilder().getNetflowTimeseries(timeseriesRequest, { top, order, fixed: fixedUIDs, interval: overrideInterval }),
      };
    }

    if (timeseriesRequest.uuid.length === 0) {
      return {
        statusCode: HttpStatus.OK,
        data: data,
      };
    }

    let items: { [metric: string]: Array<TimeseriesItem>; } = {};

    // transform check
    let transform: MetricsTransform = undefined;
    if (await MetricsTransform.checkId(timeseriesRequest.uuid[0])) {
      transform = new MetricsTransform(timeseriesRequest.uuid);
      await transform.transformIds();

      timeseriesRequest.uuid = transform.getIdsTransformed();
    }

    // ACL: filter requested ids before anything is computed. "Others" / "Deleted (N)" aggregate series carry
    // no uuid and pass the TimeseriesInterceptor, so nothing the user can't see may reach the aggregation.
    const aclGroupIds: number[] = await ACLCheck.getUserGroupsFromRequest(request);
    if (!ACLCheck.isEverythingGranted(aclGroupIds)) {
      timeseriesRequest.uuid = await ACLCheck.filterTimeseriesIds(aclGroupIds, timeseriesRequest.uuid);
      if (fixedUIDs) {
        // query string may come as a single value
        const allowed = new Set(timeseriesRequest.uuid);
        fixedUIDs = (Array.isArray(fixedUIDs) ? fixedUIDs : [fixedUIDs]).filter((id) => allowed.has(id));
      }
      if (timeseriesRequest.uuid.length === 0) {
        return {
          statusCode: HttpStatus.OK,
          data: data,
        };
      }
    }


    //let interval = Metric.getInterval(timeseriesRequest.start, timeseriesRequest.end);
    // const metricsWrapper = new MetricsWrapper(timeseriesRequest.metrics, timeseriesRequest.uuid);

    // metricsWrapper.withDeleted = includeDeleted !== DELETED_ITEMS.hide ? true : false;

    // await metricsWrapper.init();
    // const deletedIds = metricsWrapper.getDeletedIds();

    // let metricsData = await metricsWrapper.getDataFromTable(
    //   timeseriesRequest.start,
    //   timeseriesRequest.end,
    //   true,
    //   true,
    //   overrideInterval
    // ) as IMetricItem;

    const performanceBuilder = await new PerformanceBuilder(timeseriesRequest.metrics, timeseriesRequest.uuid)
      .setWithDeleted(includeDeleted !== DELETED_ITEMS.hide ? true : false)
      .setAclGroups(aclGroupIds)
      .init();

    let interval = performanceBuilder.getInterval(timeseriesRequest.start, timeseriesRequest.end);

    const deletedIds = performanceBuilder.getDeletedIds();

    let metricsData = await performanceBuilder.getTimeseries(
      timeseriesRequest.start,
      timeseriesRequest.end,
      true,
      true,
      overrideInterval
    ) as IMetricItem;

    const min5minutesInterval = MetricsWrapper.getMin5MinutesInterval();
    const hwTypes = performanceBuilder.getHwTypes();
    if (hwTypes[0] && interval === Metric.INTERVAL_1_M && min5minutesInterval.includes(hwTypes[0])) {
      interval = Metric.INTERVAL_5_M;
    }

    if (overrideInterval !== undefined) {
      interval = overrideInterval;
    }

    let metricsItem: { [metric: string]: MetricItems; } = {};
    let metricsMetadata = {};
    let itemIds = Object.keys(metricsData);

    for (const itemId in metricsData) {

      for (const metric in metricsData[itemId]) {

        if (!data.metadata.metrics[metric]) {
          data.metadata.metrics[metric] = {
            skipped: 0,
            items: 0
          };
        }

        if (skipNull && !Object.values(metricsData[itemId][metric]).some(value => value !== null)) {
          if (!deletedIds.includes(itemId)) {
            data.metadata.metrics[metric].skipped++;
          }
          continue;
        } else if (!deletedIds.includes(itemId)) {
          data.metadata.metrics[metric].items++;
        }

        if (!metricsItem[metric]) {
          metricsItem[metric] = {};
        }

        metricsItem[metric][itemId] = {
          timeseries: [],
          metadata: {},
        };

        // set start end time (datapoint ordered by db), first & last value
        if (!metricsMetadata[itemId]) {
          metricsMetadata[itemId] = {
            start: Object.keys(metricsData[itemId][metric])[0]
              ? new Date(Object.keys(metricsData[itemId][metric])[0]).getTime()
              : null,
            end: Object.keys(metricsData[itemId][metric])[0]
              ? new Date(Object.keys(metricsData[itemId][metric])[Object.keys(metricsData[itemId][metric]).length - 1]).getTime()
              : null
          };
        }

        // transform id -> metric to metric -> id
        for (const time in metricsData[itemId][metric]) {
          metricsItem[metric][itemId].timeseries.push(metricsData[itemId][metric][time]);
        }
      }
    }

    data.metadata.deleted = deletedIds.length;
    for (const itemId in metricsMetadata) {
      if (!deletedIds.includes(itemId)) {
        data.metadata.items++;
      }
    }

    // @deprecated
    // check func
    // if (timeseriesRequest && timeseriesRequest.func === METRIC_AGGREGATE.wavg) {
    //   data.items = await MetricsHelper.handleWeightedAverage(metricsItem, timeseriesRequest.metric, timeseriesRequest.start, timeseriesRequest.end);
    //   res.status(HttpStatus.OK);
    //   return {
    //     statusCode: HttpStatus.OK,
    //     data: data
    //   };
    // }

    // transform func
    if (transform) {
      for (const metric in metricsItem) {
        data.metrics[metric] = await transform.transformData(metricsItem[metric], metricsMetadata, interval);
      }
      return {
        statusCode: HttpStatus.OK,
        data: data
      };
    }

    let parentsById = {};
    let objectItemsById = {};
    let parentType: ParentType = undefined;
    let switchParent: boolean = false;
    if (parent !== undefined && hwTypes.length > 1) {
      //if (parent !== undefined && metricsClass.isMultiStorage()) {
      parentType = {
        subsystem: parent.toLowerCase(),
        hasPage: false,
        label: parent.charAt(0).toUpperCase() + parent.slice(1)
      };
    } else if (parent !== undefined) {
      // vmware datastore_vm check
      if (hwTypes[0] === 'vmware' && parent.toLowerCase() === 'datastore') {
        parent = 'vm';
        switchParent = true;
      }

      parentType = MetricsWrapper.getParentInfo(performanceBuilder.getClass() as ClassKey, hwTypes[0], parent.toLowerCase());
    }
    const objectItems = await this.metricsService.getItems(itemIds, parentType ? parentType.subsystem : undefined, true);

    for (const objectItem of objectItems) {
      objectItemsById[objectItem.item_id] = objectItem;
      if (objectItem.parents && objectItem.parents[0]) {
        parentsById[objectItem.item_id] = {
          'label': objectItem.parents[0]._parent.label,
          'url': parentType?.hasPage ? new URL().generateFromObject(objectItem.parents[0]._parent, undefined, timeseriesRequest.path, user, objectItem) : undefined
        } as ItemParent;
      }
    }

    //withDeleted
    let deletedItems: { [metric: string]: Array<TimeseriesItem>; } = {};
    itemIds = itemIds.filter(itemid => deletedIds.indexOf(itemid) === -1);

    // prepare table
    for (const metric in metricsItem) {
      items[metric] = MetricsHelper.prepareTable(metricsItem[metric], metricsMetadata, itemIds, interval, objectItemsById, parentsById, metric, timeseriesRequest.path, user);
      deletedItems[metric] = MetricsHelper.prepareTable(metricsItem[metric], metricsMetadata, deletedIds, interval, objectItemsById, parentsById, metric, timeseriesRequest.path, user, false);
    }

    //withDeleted
    if (includeDeleted === DELETED_ITEMS.show) {
      for (const metric in deletedItems) {
        items[metric] = [...items[metric], ...deletedItems[metric]];
      }
    }

    // switch parent (vmware datastore_vm)
    if (switchParent) {
      for (const metric in items) {
        for (const item of items[metric]) {
          if (item.metadata.parent && item.metadata.parent.label) {
            const originalLabel = item.metadata.name;
            item.metadata = {
              ...item.metadata,
              name: item.metadata.parent.label,
              url: item.metadata.parent.url,
              parent: {
                label: originalLabel,
                url: null
              }
            };
          }
        }
      }
    }

    // 0 = no limit
    let topItems = 0;
    if (top) {
      //const settings = await Settings.get({ keys: ['GLOB_TOP_ITEMS'] });
      topItems = +top;// +settings.GLOB_TOP_ITEMS ? +settings.GLOB_TOP_ITEMS : 100;
    }

    // sort by first metric
    const firstMetric = Object.keys(items)[0];

    // no metric returned data => nothing to sort
    if (topItems !== 0 && topItems < itemIds.length && firstMetric !== undefined) {

      switch (order) {
        case TIMESERIES_TOP_ORDER.avg:
          items[firstMetric].sort((a, b) => (a.metadata.avg > b.metadata.avg ? -1 : 1));
          break;

        case TIMESERIES_TOP_ORDER.max:
          items[firstMetric].sort((a, b) => (a.metadata.max > b.metadata.max ? -1 : 1));
          break;

        default:
          break;
      }

      const fixedItems: { [metric: string]: TimeseriesItem[]; } = {};
      const unfixedItems: { [metric: string]: TimeseriesItem[]; } = {};
      if (fixedUIDs && fixedUIDs.length && fixedUIDs.length <= topItems) {
        for (const metric in items) {
          fixedItems[metric] = items[metric].filter(i => fixedUIDs.includes(i.metadata.uuid));
          unfixedItems[metric] = items[metric].filter(i => !fixedItems[metric].includes(i));
        }
      } else {
        for (const metric in items) {
          fixedItems[metric] = [];
          unfixedItems[metric] = items[metric];
        }
      }

      // load metrics definitions
      const metricsDefinitions = await performanceBuilder.getMetrics();

      // others
      const others = unfixedItems[firstMetric].slice(topItems - fixedItems[firstMetric].length);
      const othersIds = others.map(other => other.metadata.uuid);

      let f = true;
      for (const metric in items) {

        if (othersIds.length === 0) {
          continue;
        }

        const definition = metricsDefinitions[metric];
        const isStacked = definition ? MetricsWrapper.isStacked(definition) : true;

        // not show others for selected units
        const skipOthers = MetricsWrapper.skipOthers(performanceBuilder.getClass(), objectItems[0].hw_type, objectItems[0].subsystem, metric);
        const otherItems = items[metric].filter(i => othersIds.includes(i.metadata.uuid));
        data.metadata.metrics[metric].others = otherItems.length;
        data.metadata.metrics[metric].items = data.metadata.metrics[metric].items - otherItems.length;

        const timeseries = otherItems.map(i => i.timeseries) as (number | null)[][];

        // null stays null when all items have null at that point
        const reducedTimeseries = isStacked
          ? timeseries.reduce<(number | null)[]>((r, a) => a.map((b, i) => b === null ? (r[i] ?? null) : (r[i] ?? 0) + b), [])
          : timeseries.reduce<(number | null)[]>((r, a, t) => a.map((b, i) => b === null ? (r[i] ?? null) : ((r[i] ?? 0) * t + b) / (t + 1)), []);

        items[metric] = [...fixedItems[metric], ...unfixedItems[metric].filter(i => !othersIds.includes(i.metadata.uuid))];// items.slice(0, topItems);

        if (f) {
          data.metadata.others = othersIds.length;
          data.metadata.items = data.metadata.items - othersIds.length;
          f = false;
        }

        if (skipOthers) {
          continue;
        }

        let sum: number, avg: number, max: number, min: number;

        const filtered = reducedTimeseries.filter((e): e is number => { return e !== null; });
        sum = filtered.reduce((a, b) => a + b, 0);
        avg = + Number(sum / filtered.length).toPrecision(5) || 0;
        max = Math.max(...filtered);
        //min = Math.min(...filtered);

        // top
        items[metric].push({
          metadata: {
            uuid: null,
            name: 'Others',
            start: items[metric][0]?.metadata.start ?? null,
            end: items[metric][0]?.metadata.end ?? null,
            interval: interval,
            avg: avg,
            //min: min,
            max: max,
            url: null,
          },
          timeseries: reducedTimeseries,
        });
      }
    } else {
      for (const metric in items) {
        items[metric].sort((a, b) => (a.metadata.uuid > b.metadata.uuid ? 1 : -1));
      }
    }

    //withDeleted
    if (includeDeleted === DELETED_ITEMS.compact && deletedIds.length > 0) {
      for (const metric in deletedItems) {
        // not show deleted for selected units
        if (MetricsWrapper.skipOthers(performanceBuilder.getClass(), objectItems[0].hw_type, objectItems[0].subsystem, metric)) {
          continue;
        }

        const timeseries = deletedItems[metric].map(i => i.timeseries) as (number | null)[][];
        const reducedTimeseries = timeseries.reduce<(number | null)[]>((r, a) => a.map((b, i) => b === null ? (r[i] ?? null) : (r[i] ?? 0) + b), []);

        let sum: number, avg: number, max: number;

        const filtered = reducedTimeseries.filter((e): e is number => { return e !== null; });
        sum = filtered.reduce((a, b) => a + b, 0);
        avg = + Number(sum / filtered.length).toPrecision(5) || 0;
        max = Math.max(...filtered);

        data.metadata.metrics[metric].deleted = deletedIds.length;
        if (timeseries.length > 0) {
          items[metric].push({
            metadata: {
              uuid: null,
              name: `Deleted (${deletedIds.length})`,
              start: items[metric][0]?.metadata.start ?? null,
              end: items[metric][0]?.metadata.end ?? null,
              interval: interval,
              avg: avg,
              max: max,
              url: null,
            },
            timeseries: reducedTimeseries,
          });
        }
        break;
      }
    }
    data.metrics = items;
    return {
      statusCode: HttpStatus.OK,
      data: data,
    };
  }

  /** metrics definitions for hw_type */
  @Get('v1/definitions/:hw_type')
  async metricsDefinitionByHWType(@Param('hw_type') hw_type: string): Promise<SubsystemMetricsResponseDTO> {
    let metrics = await this.metricsService.getSubsystemMetrics(hw_type);

    return {
      statusCode: HttpStatus.OK,
      data: metrics,
    };
  }

  /** save metrics definitions for hw_type */
  @Post('v1/definitions')
  @UseGuards(UserModifyGuard)
  async saveMetricsDefinitions(@Body() subsystemMetrics: SubsystemMetrics[]): Promise<BasicResponseDTO> {
    const inserted = this.metricsService.saveMetricsDefinitions(subsystemMetrics);

    return {
      statusCode: HttpStatus.OK,
      message: 'inserted ' + inserted + ' metrics definitions',
    };
  }

  /** metrics definitions for hw_type/subsystem */
  @Get('v1/definitions/:hw_type/:subsystem')
  async metricsDefinitionBySubsystem(
    @Param('hw_type') hw_type: string,
    @Param('subsystem') subsystem: string
  ): Promise<SubsystemMetricsResponseDTO> {
    let metrics = await this.metricsService.getSubsystemMetrics(hw_type, subsystem);

    return {
      statusCode: HttpStatus.OK,
      data: metrics,
    };
  }

  /** colors palette */
  @Get('v1/palette')
  getColorPallete(): ArrayResponseDTO {
    return {
      statusCode: HttpStatus.OK,
      data: Color.colors,
    };
  }

}
