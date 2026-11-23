import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@entity/objectItem.entity';
import { ACCESS_RATING } from '@const/aclResponse.constants';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { FindManyOptions, In, IsNull, Not } from 'typeorm';
import { IAvgMaxMetricItem, MetricsWrapper } from './MetricsWrapper';
import { retentionConfig } from '@xormon/config/retention.config';
import { Heartbeat } from './Heartbeat';
import { ExporterValuesEnum } from '@const/exporter.constants';
import { AgentMapping } from '@entity/agentMapping.entity';
import { IMetric } from "./Classes";
import { IMultiSpecification } from "../reporter/Reporter";
import { Interval, TimeseriesCustom, TimeseriesRequestDTO, TimeseriesRequestParams } from "@dto/timeseriesRequest.dto";
import { TimeseriesDTO } from "@dto/timeseriesResponse.dto";
import { HwTypeKey } from "@const/hwTypeKey.constants";
import { NetflowItem, NetflowTimeseries } from "./netflow/NetflowTimeseries";
import { AggregateType } from "@dto/aggregateTask.dto";
import { assertRawWindow, rawSampleQuery, RawSampleOperator } from './raw-sample-query';

type TimestampInSeconds = number;

export interface LastValuesReq {
  start?: TimestampInSeconds,
  end?: TimestampInSeconds,
  lastDaily?: boolean;
  fast?: boolean;
}
interface IMetricSimpleItem {
  [key: string]: number;
}

interface ISingleMetricItem {
  [item_id: string]: IMetricItemTimeseriesItem;
}

interface IMetricItemSingleMetric {
  [metric: string]: number;
}

interface ILastMetricItem {
  [item_id: string]: IMetricItemSingleMetric;
}

interface IMetricItemTimeseriesItem {
  [time: string]: number;
}

interface IMetricItemMetric {
  [metric: string]: IMetricItemTimeseriesItem;
}

interface IMetricItem {
  [item_id: string]: IMetricItemMetric;
}


interface IMetricItemAggregate {
  [item_id: string]: {
    [ExporterValuesEnum.avg]?: IMetricItemMetric,
    [ExporterValuesEnum.max]?: IMetricItemMetric,
    min?: IMetricItemMetric,
  };
}

/** A statistic of each object's values over the window, as aggregates() reads it. */
export type WindowAggregate = ExporterValuesEnum.avg | ExporterValuesEnum.max | 'min';
interface MetricItemStructure {
  sourceTable?: string;
  tables?: {
    [table: string]: string[]; // array of metrics
  };
  agentTables?: {
    [table: string]: string[];
  };
  itemIds: string[];
  agentMapping?: {
    [itemId: string]: string; // item_id to agent_id mapping
  };
}

interface SubsystemStructure {
  [subsystem: string]: MetricItemStructure;
}

interface HwTypeStructure {
  [hwType: string]: SubsystemStructure;
}

interface IExcluded {
  [hwType: string]: string[];
}

interface IItemIdSpecification {
  [item_id: string]: {
    hw_type: string;
    subsystem: string;
  };
}

export enum MetricInterval {
  INTERVAL_1_M = 1,
  INTERVAL_5_M = 5,
  INTERVAL_20_M = 20,
  INTERVAL_1_H = 60,
  INTERVAL_6_H = 360,
  INTERVAL_1_D = 1440,
}

export enum LastValueInterval {
  LAST_HOUR = "'1 hour'",
  LAST_DAY = "skip",
  LAST_VALUE = "'6 hour'",
}

class Metric {
  static readonly SCHEMA = 'metrics.';
  static readonly INTERVAL_1_M = MetricInterval.INTERVAL_1_M;
  static readonly INTERVAL_5_M = MetricInterval.INTERVAL_5_M;
  static readonly INTERVAL_20_M = MetricInterval.INTERVAL_20_M;
  static readonly INTERVAL_1_H = MetricInterval.INTERVAL_1_H;
  static readonly INTERVAL_6_H = MetricInterval.INTERVAL_6_H;
  static readonly INTERVAL_1_D = MetricInterval.INTERVAL_1_D;
}

const intervalMap = {
  [MetricInterval.INTERVAL_1_M]: '1m',
  [MetricInterval.INTERVAL_5_M]: '5m',
  [MetricInterval.INTERVAL_20_M]: '20m',
  [MetricInterval.INTERVAL_1_H]: '1h',
  [MetricInterval.INTERVAL_6_H]: '6h',
  [MetricInterval.INTERVAL_1_D]: '1d',
};

const underscoreIntervalMap = {
  [MetricInterval.INTERVAL_1_M]: '_1m',
  [MetricInterval.INTERVAL_5_M]: '_5m',
  [MetricInterval.INTERVAL_20_M]: '_20m',
  [MetricInterval.INTERVAL_1_H]: '_1h',
  [MetricInterval.INTERVAL_6_H]: '_6h',
  [MetricInterval.INTERVAL_1_D]: '_1d',
};

const lastValueIntervalFnMap = {
  [LastValueInterval.LAST_HOUR]: 'avg',
  [LastValueInterval.LAST_DAY]: 'last',
  [LastValueInterval.LAST_VALUE]: undefined,
};

export type SummedMetricsDefiniton = { [metric_name: string]: string[]; };
export class PerformanceBuilder {
  private entityManager = getDataSource();
  private structure: HwTypeStructure = {};
  private cascadeExcludeStructure: HwTypeStructure = {};
  private debug: boolean = false;
  public withDeleted: boolean = false;
  private deletedIds: string[] = [];
  private aclGroupIds: number[] | undefined = undefined;
  private initialized: boolean = false;
  private exists: boolean = true;
  private excluded: IExcluded = {};
  private class: string;
  private aggregateState: IMetricItemAggregate = {};
  private timeseriesState: IMetricItem = {};
  private min5minutesInterval: string[];
  private summedMetrics: SummedMetricsDefiniton = {};
  /** Minutes between the points the last window read took. */
  public readInterval?: number;

  constructor(
    private metrics: string[] = [],
    private itemIds: string[] = []
  ) { }

  addItem(itemId: string) {
    this.itemIds.push(itemId);
    return this;
  }

  /** Exact retained source samples; independent of the existing rollup API. */
  async getRawAggregates(start: number, end: number, op: RawSampleOperator) {
    assertRawWindow(start, end);
    const result: Record<string, Record<string, {value: number | null; count: number; first: string | null; last: string | null}>> = {};
    if (!this.itemIds.length) return result;
    if (!this.initialized) await this.init();
    const queries: {sql: string; params: unknown[]; columns: string[]}[] = [];
    const covered = new Set<string>();
    for (const platform of Object.values(this.structure)) {
      for (const source of Object.values(platform)) {
        // Agent/rollup-only columns need proven sample alignment — don't guess it here.
        for (const [table, keys] of Object.entries(source.tables ?? {})) {
          const columns = this.metrics.filter(key => keys.includes(key));
          if (!columns.length) continue;
          const physical = this.entityManager.getRepository(table).metadata.columns.map(column => column.databaseName);
          const query = rawSampleQuery(table, columns, physical, source.itemIds, start, end, op);
          queries.push({...query, columns});
          for (const id of source.itemIds) for (const key of columns) covered.add(`${id}\0${key}`);
        }
      }
    }
    if (this.itemIds.some(id => this.metrics.some(key => !covered.has(`${id}\0${key}`)))) {
      throw new Error('raw sample source is unavailable for one or more requested item/metric pairs');
    }
    for (const query of queries) {
      for (const row of await this.entityManager.query(query.sql, query.params)) {
        result[row.item_id] ??= {};
        query.columns.forEach((key, index) => {
          const value = row[`value_${index}`];
          result[row.item_id][key] = {value: value == null ? null : Number(value), count: Number(row[`count_${index}`]),
            first: row[`first_${index}`] == null ? null : new Date(row[`first_${index}`]).toISOString(),
            last: row[`last_${index}`] == null ? null : new Date(row[`last_${index}`]).toISOString()};
        });
      }
    }
    return result;
  }

  addItems(itemIds: string[]) {
    this.itemIds.push(...itemIds);
    return this;
  }

  async findItems(options?: FindManyOptions<ObjectItem>) {
    this.itemIds = (await this.entityManager.getRepository(ObjectItem).find(options)).map((item) => item.item_id);
    return this;
  }

  setDebug() {
    this.debug = true;
    return this;
  }

  /**
   * ACL of the requesting user for items the builder discovers itself (deleted siblings of the requested items).
   * Requested ids must be filtered by the caller. Without groups no ACL is applied (internal use).
   */
  setAclGroups(groupIds: number[]) {
    this.aclGroupIds = groupIds;

    return this;
  }

  setWithDeleted(withDeleted: boolean = true) {
    this.withDeleted = withDeleted;

    return this;
  }

  getDeletedIds(): string[] {
    return this.deletedIds;
  }

  getHwTypes(): string[] {
    return Object.keys(this.structure);
  }

  async getMetrics(): Promise<IMultiSpecification> {
    let metrics: IMultiSpecification = {};
    for (const hwType in this.structure) {
      for (const subsystem in this.structure[hwType]) {
        const subsystemMetrics = (await MetricsWrapper.getMetrics(hwType, subsystem)).filter(m => this.metrics.includes(m.metric));
        for (const metric of subsystemMetrics.filter((m) => !metrics[m.metric])) {
          metrics[metric.metric] = metric;
        }
        if (this.metrics.length === Object.keys(metrics).length) {
          return metrics;
        }
      }
    }
    return metrics;
  }

  getClass(): string {
    return this.class;
  }

  async getLastValues(
    lastInterval?: LastValueInterval,
    order: 'asc' | 'desc' = 'desc',
  ) {
    if (!this.initialized) {
      await this.init();
    }

    let interval = Metric.INTERVAL_5_M;
    let agentMappingIds: string = '';

    const isLastValue = lastInterval === LastValueInterval.LAST_VALUE;

    if (lastInterval === LastValueInterval.LAST_DAY) {
      interval = Metric.INTERVAL_1_D;
    }

    if (this.exists) {
      if (lastInterval) {

        let unionQuery: string = '';
        for (const hwType in this.structure) {
          for (const subsystem in this.structure[hwType]) {
            if (!this.structure[hwType][subsystem].itemIds || (!this.structure[hwType][subsystem].tables && !this.structure[hwType][subsystem].agentTables)) {
              continue;
            }

            let performanceTables = this.structure[hwType][subsystem].tables;
            let agentTables = this.structure[hwType][subsystem].agentTables;
            let transformedTables: boolean = false;

            if (!performanceTables && agentTables && Object.keys(agentTables).length > 0) {
              this.structure[hwType][subsystem].tables = {
                [this.structure[hwType][subsystem].sourceTable]: []
              };
              transformedTables = true;
            }

            // if (!performanceTables && agentTables && Object.keys(agentTables).length > 0) {
            //   this.structure[hwType][subsystem].tables = Object.assign({}, agentTables);
            //   this.structure[hwType][subsystem].itemIds = Object.values(this.structure[hwType][subsystem].agentMapping);
            //   agentTables = {};
            //   transformedTables = true;

            //   for (const itemId in this.structure[hwType][subsystem].agentMapping) {
            //     if (agentMappingIds.length > 0) {
            //       agentMappingIds += ', ';
            //     }
            //     agentMappingIds += `('${this.structure[hwType][subsystem].agentMapping[itemId]}', '${itemId}')`;
            //   }
            // }

            const [_firstTable, _queryFromPart] = this.genQueryTablePart(hwType, subsystem, interval, '', isLastValue);
            let metrics = this.genMetricsQueryPart(hwType, subsystem, lastValueIntervalFnMap[lastInterval], _firstTable);
            let dbArray = isLastValue ? this.genAnyIdsArray(hwType, subsystem) : this.genIdsArray(hwType, subsystem);

            if (unionQuery.length !== 0) {
              unionQuery += ' UNION ';
            }

            let [firstTable, queryFromPart] = this.genQueryTablePart(hwType, subsystem, interval, metrics, isLastValue, transformedTables);

            // If there are agent tables, we need to add them to the query
            if (agentTables && Object.keys(agentTables).length > 0) {
              for (const itemId in this.structure[hwType][subsystem].agentMapping) {
                if (agentMappingIds.length > 0) {
                  agentMappingIds += ', ';
                }
                agentMappingIds += `('${this.structure[hwType][subsystem].agentMapping[itemId]}', '${itemId}')`;
              }

              let firstAgentTable: boolean = true;
              for (const agentTable in this.sortObject(agentTables)) {
                let table = agentTable + underscoreIntervalMap[interval];

                if (firstAgentTable) {
                  queryFromPart += ` LEFT JOIN map on map.item_id = ${firstTable}.item_id LEFT JOIN ${table} ON ${table}.item_id = map.agent_id AND ${table}.bucket = ${firstTable}.bucket`;
                  if (isLastValue) {
                    queryFromPart += ` AND ${table}.bucket > now() - INTERVAL '6 hours'`;
                  } else {
                    queryFromPart += ` AND ${table}.bucket > now() - INTERVAL ${lastInterval}`;
                  }
                  firstAgentTable = false;
                } else {
                  queryFromPart += ` LEFT JOIN ${table} ON ${table}.item_id = map.agent_id AND ${table}.bucket = ${firstTable}.bucket`;
                  if (isLastValue) {
                    queryFromPart += ` AND ${table}.bucket > now() - INTERVAL '6 hours'`;
                  } else {
                    queryFromPart += ` AND ${table}.bucket > now() - INTERVAL ${lastInterval}`;
                  }
                }
              }
            }

            unionQuery += isLastValue
              ? `(SELECT * FROM (${queryFromPart} WHERE ${firstTable}.bucket > now () - INTERVAL '6 hours' ORDER BY ${firstTable}.item_id, ${firstTable}.bucket DESC) subselect WHERE subselect.item_id = ANY ${dbArray})`
              : `(${queryFromPart} WHERE${lastInterval !== LastValueInterval.LAST_DAY ? ` ${firstTable}.bucket > now() - INTERVAL ${lastInterval} and` : ""} ${firstTable}.item_id in ${dbArray} GROUP BY ${transformedTables ? `map.item_id, ${firstTable}.item_id, agent_id` : `${firstTable}.item_id`} ORDER BY ${firstTable}.item_id DESC) `;
          }
        }

        if (!unionQuery) return {};

        if (agentMappingIds.length > 0) {
          unionQuery = `with map (agent_id, item_id) as (values ${agentMappingIds})\n` + unionQuery;
        }

        //console.log(unionQuery);

        const query = await this.entityManager.query(unionQuery);

        let metricsItems: ILastMetricItem = {};
        for (const queryItem of query) {
          if (!metricsItems[queryItem['item_id']]) {
            metricsItems[queryItem['item_id']] = {};
          }
          for (const queryItemMetric in queryItem) {
            if (!['item_id'].includes(queryItemMetric)) {
              if (!metricsItems[queryItem['item_id']][queryItemMetric]) {
                if (queryItemMetric === 'bucket') {
                  metricsItems[queryItem['item_id']][queryItemMetric] = new Date(queryItem[queryItemMetric]).getTime() / 1000;
                } else {
                  metricsItems[queryItem['item_id']][queryItemMetric] = queryItem[queryItemMetric];
                }
              }
            }
          }
        }
        return metricsItems;

      } else {
        //skip 6H take daily value instead
        let orderOfIntervals = order === 'desc'
          ? [MetricInterval.INTERVAL_1_D, MetricInterval.INTERVAL_1_H, MetricInterval.INTERVAL_5_M]
          : [MetricInterval.INTERVAL_5_M, MetricInterval.INTERVAL_1_H, MetricInterval.INTERVAL_1_D];

        let metricsItems: ILastMetricItem = {};
        let foundItemIdMap: Record<string, boolean> = {};
        for (const interval of orderOfIntervals) {
          try {
            const query = await this.getLastValuesByIntervalExludeIds(interval, foundItemIdMap);
            for (const queryItem of query) {
              if (!metricsItems[queryItem['item_id']]) {
                metricsItems[queryItem['item_id']] = {};
              }
              for (const queryItemMetric in queryItem) {
                foundItemIdMap[queryItem['item_id']] = true;
                if (!['item_id'].includes(queryItemMetric)) {
                  if (!metricsItems[queryItem['item_id']][queryItemMetric]) {
                    if (queryItemMetric === 'bucket') {
                      metricsItems[queryItem['item_id']][queryItemMetric] = new Date(queryItem[queryItemMetric]).getTime() / 1000;
                    } else {
                      metricsItems[queryItem['item_id']][queryItemMetric] = queryItem[queryItemMetric];
                    }
                  }
                }
              }
            }
          } catch (error) {
            console.error('Error in getLastValues: ', error);
          }
        }
        return metricsItems;
      }

    }

    return {};
  }

  private async getLastValuesByIntervalExludeIds(
    metricInterval: MetricInterval,
    excludeIdsMap: Record<string, any> = {},
  ) {

    const intervalBucketBetweenMap = {
      [MetricInterval.INTERVAL_5_M]: "WHERE bucket > now() - INTERVAL '6 hours' ",
      [MetricInterval.INTERVAL_1_H]: "WHERE bucket > now() - INTERVAL '36 hours' ",
      [MetricInterval.INTERVAL_1_D]: '',//LIKE WE SHOULD ADD MAX LAST VALUE RANGE I THINK!
    };

    const intervalMap = {
      [MetricInterval.INTERVAL_5_M]: "INTERVAL '6 hours' ",
      [MetricInterval.INTERVAL_1_H]: "INTERVAL '36 hours' ",
      [MetricInterval.INTERVAL_1_D]: "INTERVAL '7 days'",
    };

    let unionQuery: string = '';
    let agentMappingIds: string = '';

    for (const hwType in this.structure) {
      for (const subsystem in this.structure[hwType]) {
        if (!this.structure[hwType][subsystem].itemIds || (!this.structure[hwType][subsystem].tables && !this.structure[hwType][subsystem].agentTables)) {
          continue;
        }

        let performanceTables = this.structure[hwType][subsystem].tables;
        let agentTables = this.structure[hwType][subsystem].agentTables;
        let transformedTables: boolean = false;

        if (!performanceTables && agentTables && Object.keys(agentTables).length > 0) {
          this.structure[hwType][subsystem].tables = {
            [this.structure[hwType][subsystem].sourceTable]: []
          };
          transformedTables = true;
        }

        // if (!performanceTables && agentTables && Object.keys(agentTables).length > 0) {
        //   this.structure[hwType][subsystem].tables = Object.assign({}, agentTables);
        //   this.structure[hwType][subsystem].itemIds = Object.values(this.structure[hwType][subsystem].agentMapping);
        //   agentTables = {};
        //   transformedTables = true;

        //   for (const itemId in this.structure[hwType][subsystem].agentMapping) {
        //     if (agentMappingIds.length > 0) {
        //       agentMappingIds += ', ';
        //     }
        //     agentMappingIds += `('${this.structure[hwType][subsystem].agentMapping[itemId]}', '${itemId}')`;
        //   }
        // }


        let [_firstTable, _queryFromPart] = this.genQueryTablePart(hwType, subsystem, metricInterval, '', true, transformedTables);
        let metrics = this.genMetricsQueryPart(hwType, subsystem, undefined, _firstTable);

        if (unionQuery.length !== 0) {
          unionQuery += ' UNION ';
        }
        let [firstTable, queryFromPart] = this.genQueryTablePart(hwType, subsystem, metricInterval, metrics, true, transformedTables);

        // If there are agent tables, we need to add them to the query
        if (agentTables && Object.keys(agentTables).length > 0) {
          for (const itemId in this.structure[hwType][subsystem].agentMapping) {
            if (agentMappingIds.length > 0) {
              agentMappingIds += ', ';
            }
            agentMappingIds += `('${this.structure[hwType][subsystem].agentMapping[itemId]}', '${itemId}')`;
          }

          let firstAgentTable: boolean = true;
          for (const agentTable in this.sortObject(agentTables)) {
            let table = agentTable + underscoreIntervalMap[metricInterval];

            if (firstAgentTable) {
              queryFromPart += ` LEFT JOIN map on map.item_id = ${firstTable}.item_id LEFT JOIN ${table} ON ${table}.item_id = map.agent_id AND ${table}.bucket = ${firstTable}.bucket`;
              queryFromPart += ` AND ${table}.bucket > now() - ${intervalMap[metricInterval]}`;
              firstAgentTable = false;
            } else {
              queryFromPart += ` LEFT JOIN ${table} ON ${table}.item_id = map.agent_id AND ${table}.bucket = ${firstTable}.bucket`;
              queryFromPart += ` AND ${table}.bucket > now() - ${intervalMap[metricInterval]}`;
            }
          }
        }

        let dbArray = this.genAnyIdsArray(hwType, subsystem, excludeIdsMap);

        if (dbArray === "(VALUES (''))") {
          continue;
        }

        unionQuery += `(SELECT * FROM (${queryFromPart} ${intervalBucketBetweenMap[metricInterval]} ORDER BY ${firstTable}.item_id, ${firstTable}.bucket DESC) subselect WHERE subselect.item_id = ANY ${dbArray})`;
      }

    }
    if (!unionQuery) return {};

    if (agentMappingIds.length > 0) {
      unionQuery = `with map (agent_id, item_id) as (values ${agentMappingIds})\n` + unionQuery;
    }

    //console.log(unionQuery);

    return await this.entityManager.query(unionQuery);;

  }

  async getLastTimestamps(chosenAggregate?: AggregateType) {
    let dateType: 'time' | 'bucket' = chosenAggregate ? 'bucket' : 'time';
    let tableType: string = chosenAggregate ? `_${chosenAggregate}` : '';

    if (!this.initialized) {
      await this.init();
    }
    if (this.exists) {

      let unionQuery: string = '';

      for (const hwType in this.structure) {
        for (const subsystem in this.structure[hwType]) {

          if (!this.structure[hwType][subsystem].itemIds) {
            continue;
          }

          try {
            // table check
            const repository = this.entityManager.getRepository('metrics.metrics_' + hwType + '_' + subsystem);
            if (!repository.metadata.columns) {
              continue;
            }
          } catch (e) {
            continue;
          }

          let dbArray = this.genIdsArray(hwType, subsystem);

          if (unionQuery.length !== 0) {
            unionQuery += 'UNION ';
          } else {
            unionQuery +=
              `(SELECT item_id, last(${dateType}, ${dateType}) as time FROM ` +
              Metric.SCHEMA +
              'metrics_' +
              hwType +
              '_' +
              subsystem + tableType +
              " WHERE item_id IN " +
              dbArray +
              " group by item_id) ";
          }
        }
      }
      const query = await this.entityManager.query(unionQuery);

      let metricsItems = {};
      for (const queryItem of query) {
        if (!metricsItems[queryItem['item_id']]) {
          metricsItems[queryItem['item_id']] = queryItem['time'];
        }
      }
      return metricsItems;

    }

    return {};
  }

  async getLastValuesForTimeRange(
    start: TimestampInSeconds,
    end: TimestampInSeconds,
    overrideInterval?: 1 | 5 | 60 | 360 | 1440
  ) {

    if (!this.initialized) {
      await this.init();
    }

    if (this.exists) {
      let interval = this.getInterval(start, end);
      let unionQuery: string = '';
      let agentMappingIds: string = '';

      if (overrideInterval !== undefined) {
        if (overrideInterval === Metric.INTERVAL_1_M) {
          interval = Metric.INTERVAL_5_M;
        } else {
          interval = overrideInterval;
        }
      }
      this.readInterval = interval;

      for (const hwType in this.structure) {
        for (const subsystem in this.structure[hwType]) {
          if (!this.structure[hwType][subsystem].itemIds || (!this.structure[hwType][subsystem].tables && !this.structure[hwType][subsystem].agentTables)) {
            continue;
          }

          //this can be cached in a class variable
          //and reset when items are changed

          let queryFromPart = '';
          let firstTable = '';

          let performanceTables = this.structure[hwType][subsystem].tables;
          let agentTables = this.structure[hwType][subsystem].agentTables;
          let transformedTables: boolean = false;

          if (!performanceTables && agentTables && Object.keys(agentTables).length > 0) {
            performanceTables = {
              [this.structure[hwType][subsystem].sourceTable]: []
            };
            transformedTables = true;
          }

          let _firstTable = await this.getTable(Object.keys(performanceTables)[0], hwType, start, end, interval);
          let metrics = this.genMetricsQueryPart(hwType, subsystem, undefined, _firstTable);


          // if (!performanceTables && agentTables && Object.keys(agentTables).length > 0) {
          //   performanceTables = Object.assign({}, agentTables);
          //   this.structure[hwType][subsystem].itemIds = Object.values(this.structure[hwType][subsystem].agentMapping);
          //   agentTables = {};
          //   transformedTables = true;

          //   for (const itemId in this.structure[hwType][subsystem].agentMapping) {
          //     if (agentMappingIds.length > 0) {
          //       agentMappingIds += ', ';
          //     }
          //     agentMappingIds += `('${this.structure[hwType][subsystem].agentMapping[itemId]}', '${itemId}')`;
          //   }
          // }

          for (const performanceTable in this.sortObject(performanceTables)) {
            let table = performanceTable + underscoreIntervalMap[interval];
            if (queryFromPart.length !== 0) {
              queryFromPart += ` INNER JOIN ${table} ON ${firstTable}.item_id = ${table}.item_id AND ${firstTable}.bucket = ${table}.bucket `;
            }
            else {
              firstTable = table;
              queryFromPart = `SELECT ${firstTable}.bucket as newTime, ${transformedTables ? `map.item_id, map.agent_id` : `${firstTable}.item_id`}, ${metrics} FROM ${table} `;

              //if (transformedTables) {
              //  queryFromPart += ` INNER JOIN map ON map.agent_id = ${table}.item_id`;
              //}
            }
          }

          let dbArray = this.genIdsArray(hwType, subsystem);

          // If there are agent tables, we need to add them to the query
          if (agentTables && Object.keys(agentTables).length > 0) {
            for (const itemId in this.structure[hwType][subsystem].agentMapping) {
              if (agentMappingIds.length > 0) {
                agentMappingIds += ', ';
              }
              agentMappingIds += `('${this.structure[hwType][subsystem].agentMapping[itemId]}', '${itemId}')`;
            }

            let firstAgentTable: boolean = true;
            for (const agentTable in this.sortObject(agentTables)) {
              let table = await this.getTable(agentTable, hwType, start, end, interval);

              if (firstAgentTable) {
                queryFromPart += ` LEFT JOIN map on map.item_id = ${firstTable}.item_id LEFT JOIN ${table} ON ${table}.item_id = map.agent_id AND ${table}.bucket = ${firstTable}.bucket AND ${table}.bucket >= '${new Date(start * 1000).toISOString()}' AND ${table}.bucket < '${new Date(end * 1000).toISOString()}'`;
                firstAgentTable = false;
              } else {
                queryFromPart += ` LEFT JOIN ${table} ON ${table}.item_id = map.agent_id AND ${table}.bucket = ${firstTable}.bucket AND ${table}.bucket >= '${new Date(start * 1000).toISOString()}' AND ${table}.bucket < '${new Date(end * 1000).toISOString()}'`;
              }
            }
          }

          if (unionQuery.length !== 0) {
            unionQuery += 'UNION ';
          }
          unionQuery +=
            '(' + queryFromPart +
            " WHERE " + firstTable + ".bucket >= '" +
            new Date(start * 1000).toISOString() +
            "' AND " + firstTable + ".bucket < '" +
            new Date(end * 1000).toISOString() +
            "' AND " + firstTable + ".item_id IN " +
            dbArray +
            ')';
        }
      }

      if (!unionQuery) return {};

      if (agentMappingIds.length > 0) {
        unionQuery = `with map (agent_id, item_id) as (values ${agentMappingIds})\n` + unionQuery;
      }

      //console.log(unionQuery);

      unionQuery = "CREATE TEMP TABLE temp_metrics_data AS " + unionQuery + "; ";
      const aggregateQuery = `SELECT DISTINCT ON (item_id) * FROM temp_metrics_data ORDER BY item_id, newTime DESC;`;
      //this.setDebug();

      let startTime = Date.now();

      //start transaction
      let query = [];
      const qr = this.entityManager.createQueryRunner();
      await qr.connect();
      await qr.startTransaction();
      try {
        await qr.query('DROP TABLE IF EXISTS temp_metrics_data;');
        await qr.query(unionQuery);
        this.debugLog(`TMP table Query lasted: ${(Date.now() - startTime) / 1000} secs.`);
        startTime = Date.now();
        query = await qr.query(aggregateQuery);
        this.debugLog(`Aggregate Query lasted: ${(Date.now() - startTime) / 1000} secs.`);
        await qr.commitTransaction();
      } catch (error) {
        await qr.rollbackTransaction();
        throw error;
      }
      finally {
        await qr.release();
      }


      startTime = Date.now();

      let from_to = new Date(end * 1000).toISOString();

      let metricsItems: IMetricItem = {};
      for (const queryItem of query) {
        if (queryItem['item_id'] === '') {
          continue;
        }
        if (!metricsItems[queryItem['item_id']]) {
          metricsItems[queryItem['item_id']] = {};
        }
        if (queryItem['newTime']) {
          from_to = new Date(queryItem['newTime']).toISOString();
        } else if (queryItem['newtime']) {
          from_to = new Date(queryItem['newtime']).toISOString();
        }
        for (const queryItemMetric in queryItem) {
          if (!['item_id', 'newTime', 'newtime'].includes(queryItemMetric)) {
            if (!metricsItems[queryItem['item_id']][queryItemMetric]) {
              metricsItems[queryItem['item_id']][queryItemMetric] = {
                [from_to]: null
              };
            }
            metricsItems[queryItem['item_id']][queryItemMetric][from_to] = queryItem[queryItemMetric];
          }
        }
      }

      this.debugLog(`Structuring lasted: ${(Date.now() - startTime) / 1000} secs.`);

      return metricsItems;
    }

    return {};
  }

  setSummedMetrics(metrics: Record<string, string[]>) {
    this.summedMetrics = metrics;
  }

  async aggregates(
    start: TimestampInSeconds,
    end: TimestampInSeconds,
    aggregateTypes: WindowAggregate[],
    overrideInterval?: 1 | 5 | 20 | 60 | 360 | 1440
  ) {

    this.aggregateState = {};

    if (aggregateTypes.length === 0) {
      console.error('No aggregate types provided');
      return this;
    }
    const types = [...new Set(aggregateTypes)];
    if (!this.initialized) {
      await this.init();
    }
    if (this.exists) {
      let interval = this.getInterval(start, end);
      interval = interval === Metric.INTERVAL_1_M ? Metric.INTERVAL_5_M : interval;
      let unionQuery: string = '';
      let agentMappingIds: string = '';

      if (overrideInterval !== undefined) {
        interval = overrideInterval;
      }
      if (aggregateTypes.includes(ExporterValuesEnum.avg) && interval === Metric.INTERVAL_1_M) {
        interval = Metric.INTERVAL_5_M;
      }

      if (interval === Metric.INTERVAL_1_M && Object.keys(this.structure).find((hwType) => this.min5minutesInterval.includes(hwType))) {
        interval = Metric.INTERVAL_5_M;
      }
      this.readInterval = interval;

      for (const hwType in this.structure) {
        for (const subsystem in this.structure[hwType]) {
          if (!this.structure[hwType][subsystem].itemIds || (!this.structure[hwType][subsystem].tables && !this.structure[hwType][subsystem].agentTables)) {
            continue;
          }

          let queryFromPart = '';
          let firstTable = '';

          let performanceTables = this.structure[hwType][subsystem].tables;
          let agentTables = this.structure[hwType][subsystem].agentTables;
          let transformedTables: boolean = false;

          if (!performanceTables && agentTables && Object.keys(agentTables).length > 0) {
            performanceTables = {
              [this.structure[hwType][subsystem].sourceTable]: []
            };
            transformedTables = true;
          }

          let _firstTable = await this.getTable(Object.keys(performanceTables)[0], hwType, start, end, interval);
          let metrics = this.genMetricsQueryPart(hwType, subsystem, undefined, _firstTable);

          // if (!performanceTables && agentTables && Object.keys(agentTables).length > 0) {
          //   performanceTables = Object.assign({}, agentTables);
          //   this.structure[hwType][subsystem].itemIds = Object.values(this.structure[hwType][subsystem].agentMapping);
          //   agentTables = {};
          //   transformedTables = true;

          //   for (const itemId in this.structure[hwType][subsystem].agentMapping) {
          //     if (agentMappingIds.length > 0) {
          //       agentMappingIds += ', ';
          //     }
          //     agentMappingIds += `('${this.structure[hwType][subsystem].agentMapping[itemId]}', '${itemId}')`;
          //   }
          // }

          for (const performanceTable in this.sortObject(performanceTables)) {
            let table = performanceTable + underscoreIntervalMap[interval];
            if (queryFromPart.length !== 0) {
              queryFromPart += ` INNER JOIN ${table} ON ${table}.item_id = ${firstTable}.item_id AND ${firstTable}.bucket = ${table}.bucket `;
            }
            else {
              firstTable = table;
              queryFromPart = `SELECT ${firstTable}.bucket as newTime, ${transformedTables ? `map.item_id, map.agent_id` : `${firstTable}.item_id`}, ${metrics} FROM ${table} `;

              //if (transformedTables) {
              //  queryFromPart += ` INNER JOIN map ON map.agent_id = ${table}.item_id`;
              //}
            }
          }

          let dbArray = this.genIdsArray(hwType, subsystem);

          // If there are agent tables, we need to add them to the query
          if (agentTables && Object.keys(agentTables).length > 0) {
            for (const itemId in this.structure[hwType][subsystem].agentMapping) {
              if (agentMappingIds.length > 0) {
                agentMappingIds += ', ';
              }
              agentMappingIds += `('${this.structure[hwType][subsystem].agentMapping[itemId]}', '${itemId}')`;
            }

            let firstAgentTable: boolean = true;
            for (const agentTable in this.sortObject(agentTables)) {
              let table = await this.getTable(agentTable, hwType, start, end, interval);

              if (firstAgentTable) {
                queryFromPart += ` LEFT JOIN map on map.item_id = ${firstTable}.item_id LEFT JOIN ${table} ON ${table}.item_id = map.agent_id AND ${table}.bucket = ${firstTable}.bucket AND ${table}.bucket >= '${new Date(start * 1000).toISOString()}' AND ${table}.bucket < '${new Date(end * 1000).toISOString()}'`;
                firstAgentTable = false;
              } else {
                queryFromPart += ` LEFT JOIN ${table} ON ${table}.item_id = map.agent_id AND ${table}.bucket = ${firstTable}.bucket AND ${table}.bucket >= '${new Date(start * 1000).toISOString()}' AND ${table}.bucket < '${new Date(end * 1000).toISOString()}'`;
              }
            }
          }

          if (unionQuery.length !== 0) {
            unionQuery += 'UNION ';
          }
          unionQuery +=
            '(' + queryFromPart +
            " WHERE " + firstTable + ".bucket >= '" +
            new Date(start * 1000).toISOString() +
            "' AND " + firstTable + ".bucket < '" +
            new Date(end * 1000).toISOString() +
            "' AND " + firstTable + ".item_id IN " +
            dbArray +
            ')';
        }
      }

      if (!unionQuery) return this;

      if (agentMappingIds.length > 0) {
        unionQuery = `with map (agent_id, item_id) as (values ${agentMappingIds})\n` + unionQuery;
      }

      unionQuery = "CREATE TEMP TABLE temp_metrics_data AS " + unionQuery + "; ";
      const aggregateQuery = `SELECT item_id,${types.map(type => this.metrics.map(metric => `${type}("${metric}") as ${`"${type}_${metric}"`}`).join(", ")).join(", ")}${this.summedMetrics && Object.keys(this.summedMetrics).length ? "," + Object.keys(this.summedMetrics).map(ms => types.map(type => `${type}(${this.summedMetrics[ms].map(m => `"${m}"`).join(" + ")}) as "${type}_${ms}"`)).join(", ") : ""} FROM temp_metrics_data GROUP BY item_id;`;
      //this.setDebug();

      let startTime = Date.now();

      //start transaction
      let query = [];
      const qr = this.entityManager.createQueryRunner();
      await qr.connect();
      await qr.startTransaction();
      try {
        await qr.query('DROP TABLE IF EXISTS temp_metrics_data;');
        await qr.query(unionQuery);
        query = await qr.query(aggregateQuery);
        await qr.commitTransaction();
      } catch (error) {
        await qr.rollbackTransaction();
        throw error;
      }
      finally {
        await qr.release();
      }

      this.debugLog(`Query lasted: ${(Date.now() - startTime) / 1000} secs.`);

      // structure data
      startTime = Date.now();

      let from_to = new Date(start * 1000).toISOString() + "/" + new Date(end * 1000).toISOString();

      let metricsItems: IMetricItemAggregate = {};
      for (const queryItem of query) {
        if (queryItem['item_id'] === '') {
          continue;
        }
        if (!metricsItems[queryItem['item_id']]) {
          metricsItems[queryItem['item_id']] = {};
          for (const type of types) {
            metricsItems[queryItem['item_id']][type] = {};
          }
        }
        for (const queryItemMetric in queryItem) {
          if (!['item_id', 'newTime', 'newtime'].includes(queryItemMetric)) {
            const [type, ...metricParts] = queryItemMetric.split('_');
            const metric = metricParts.join('_');
            if (!type || !metric) {
              console.error('Invalid metric name: ' + queryItemMetric);
              continue;
            }
            if (!metricsItems[queryItem['item_id']][type][metric]) {
              metricsItems[queryItem['item_id']][type][metric] = {
                [from_to]: null
              };
            }
            metricsItems[queryItem['item_id']][type][metric][from_to] = queryItem[queryItemMetric] !== null && queryItem[queryItemMetric] !== undefined ? Number(queryItem[queryItemMetric]) : null;
          }
        }
      }

      this.debugLog(`Structuring lasted: ${(Date.now() - startTime) / 1000} secs.`);

      this.aggregateState = metricsItems;
    }

    return this;
  }

  resetStates() {
    this.aggregateState = {};
  }

  async getAggregates(
    start?: number,
    end?: number,
    aggregateTypes?: WindowAggregate[],
    overrideInterval?: 1 | 5 | 60 | 360 | 1440
  ) {

    if (!start || !end || !aggregateTypes) {
      return this.aggregateState;
    }

    await this.aggregates(start, end, aggregateTypes, overrideInterval);
    return this.aggregateState;
  }

  transormAggregateToSingleType(type: WindowAggregate) {
    const items: IMetricItem = {};

    if (!this.aggregateState) return {};

    for (const itemId in this.aggregateState) {
      if (this.aggregateState[itemId][type]) {
        items[itemId] = this.aggregateState[itemId][type];
      }
    }
    return items;
  }

  getAvgMaxPerMetric(): IAvgMaxMetricItem | {} {
    const items: IAvgMaxMetricItem = {};

    if (!this.aggregateState) return {};
    for (const itemId of Object.keys(this.aggregateState)) {
      let metricBody = {};
      for (const type of Object.keys(this.aggregateState[itemId])) {
        for (const metric of Object.keys(this.aggregateState[itemId][type])) {
          if (!metricBody[metric]) {
            metricBody[metric] = {};
          }
          Object.assign(metricBody[metric], { [type]: Object.values(this.aggregateState[itemId][type][metric])[0] });
        }
      }
      items[itemId] = metricBody;
    }
    return items;
  }

  private sortObject(obj: any) {
    return obj ? Object.keys(obj).sort().reduce((r, k) => (r[k] = obj[k], r), {}) : {};
  }

  async getTimeseries(
    start: TimestampInSeconds,
    end: TimestampInSeconds,
    separately: boolean = true,
    heartbeat: boolean = false,
    overrideInterval?: Interval
  ): Promise<IMetricItem | ISingleMetricItem | {}> {
    if (!this.initialized) {
      await this.init();
    }
    if (this.exists) {
      let interval = this.getInterval(start, end);
      let unionQuery: string = '';
      let agentMappingIds: string = '';
      let itemSpecification: IItemIdSpecification = {}; // for heartbeat

      if (overrideInterval !== undefined) {
        interval = overrideInterval;
      }

      for (const hwType in this.structure) {
        for (const subsystem in this.structure[hwType]) {
          if (!this.structure[hwType][subsystem].itemIds || (!this.structure[hwType][subsystem].tables && !this.structure[hwType][subsystem].agentTables)) {
            continue;
          }

          if (unionQuery.length !== 0) {
            unionQuery += ' UNION ';
          }

          let timeColumn: string = 'bucket';

          let performanceTables = this.structure[hwType][subsystem].tables;
          let agentTables = this.structure[hwType][subsystem].agentTables;

          let i = 0;
          let fTable: string = '';

          for (const [i, value] of this.structure[hwType][subsystem].itemIds.entries()) {
            itemSpecification[value] = {
              // for heartbeat
              hw_type: hwType,
              subsystem: subsystem,
            };
          }

          let transformedTables: boolean = false;
          if (!performanceTables && agentTables && Object.keys(agentTables).length > 0) {
            performanceTables = {
              [this.structure[hwType][subsystem].sourceTable]: []
            };
            transformedTables = true;
          }

          if (!performanceTables) {
            continue;
          }

          let _firstTable = await this.getTable(Object.keys(performanceTables)[0], hwType, start, end, interval);
          let metrics = this.genMetricsQueryPart(hwType, subsystem, undefined, _firstTable);

          // if (!performanceTables && agentTables && Object.keys(agentTables).length > 0) {
          //   performanceTables = Object.assign({}, agentTables);
          //   this.structure[hwType][subsystem].itemIds = Object.values(this.structure[hwType][subsystem].agentMapping);
          //   agentTables = {};
          //   transformedTables = true;

          //   for (const itemId in this.structure[hwType][subsystem].agentMapping) {
          //     if (agentMappingIds.length > 0) {
          //       agentMappingIds += ', ';
          //     }
          //     agentMappingIds += `('${this.structure[hwType][subsystem].agentMapping[itemId]}', '${itemId}')`;
          //   }
          // }

          for (const performanceTable in this.sortObject(performanceTables)) {
            let table = await this.getTable(performanceTable, hwType, start, end, interval);

            if (i === 0) {
              unionQuery += `(SELECT ${table.replace("metrics.", "")}.${timeColumn} as newTime, ${metrics}, ${transformedTables ? `map.item_id, map.agent_id` : `${table}.item_id`} FROM ${table}`;
              //if (transformedTables) {
              //  unionQuery += ` INNER JOIN map ON map.item_id = ${table}.item_id`;
              //}
              fTable = table;
            } else {
              //unionQuery += ` LEFT JOIN ${table} ON ${table}.item_id = ${transformedTables ? `${fTable}.agent_id` : `${fTable}.item_id`} AND ${table}.bucket = ${fTable}.bucket`;
              unionQuery += ` LEFT JOIN ${table} ON ${table}.item_id = ${fTable}.item_id AND ${table}.bucket = ${fTable}.bucket AND ${table}.${timeColumn} >= '${new Date(start * 1000).toISOString()}' AND ${table}.${timeColumn} < '${new Date(end * 1000).toISOString()}'`;
            }

            i++;
          }

          let dbArray = this.genIdsArray(hwType, subsystem);

          // If there are agent tables, we need to add them to the query
          if (agentTables && Object.keys(agentTables).length > 0) {
            for (const itemId in this.structure[hwType][subsystem].agentMapping) {
              if (agentMappingIds.length > 0) {
                agentMappingIds += ', ';
              }
              agentMappingIds += `('${this.structure[hwType][subsystem].agentMapping[itemId]}', '${itemId}')`;
            }

            let firstAgentTable: boolean = true;
            for (const agentTable in this.sortObject(agentTables)) {
              let table = await this.getTable(agentTable, hwType, start, end, interval);

              if (firstAgentTable) {
                unionQuery += ` LEFT JOIN map on map.item_id = ${fTable}.item_id LEFT JOIN ${table} ON ${table}.item_id = map.agent_id AND ${table}.bucket = ${fTable}.bucket AND ${table}.${timeColumn} >= '${new Date(start * 1000).toISOString()}' AND ${table}.${timeColumn} < '${new Date(end * 1000).toISOString()}'`;
                firstAgentTable = false;
              } else {
                unionQuery += ` LEFT JOIN ${table} ON ${table}.item_id = map.agent_id AND ${table}.bucket = ${fTable}.bucket AND ${table}.${timeColumn} >= '${new Date(start * 1000).toISOString()}' AND ${table}.${timeColumn} < '${new Date(end * 1000).toISOString()}'`;
              }
            }
          }

          unionQuery += ` WHERE ${fTable}.${timeColumn} >= '${new Date(start * 1000).toISOString()}' AND ${fTable}.${timeColumn} < '${new Date(end * 1000).toISOString()}' AND ${fTable}.item_id IN ${dbArray})`;
        }
      }

      if (agentMappingIds.length > 0) {
        unionQuery = `with map (agent_id, item_id) as (values ${agentMappingIds})\n` + unionQuery;
      }

      //this.setDebug();

      let startTime = Date.now();
      const query = await this.entityManager.query(unionQuery);
      //console.log(unionQuery);
      this.debugLog(`Query lasted: ${(Date.now() - startTime) / 1000} secs.`);

      // structure data
      startTime = Date.now();

      let timeObject: { [time: string]: number; } = {};
      const startTimestamp = Math.floor(start - (start % (60 * interval)));
      for (let timestamp = startTimestamp; timestamp < end; timestamp += interval * 60) {
        timeObject[new Date(timestamp * 1000).toISOString()] = null;
      }

      let metricsItems: IMetricItem = {};
      if (separately) {
        for (const queryItem of query) {
          if (queryItem['item_id'] === '') {
            continue;
          }
          const time = new Date(queryItem['newtime']).toISOString();
          if (!metricsItems[queryItem['item_id']]) {
            metricsItems[queryItem['item_id']] = {};
          }
          for (const queryItemMetric in queryItem) {
            if (!['item_id', 'newtime', 'agent_id'].includes(queryItemMetric)) {
              if (!metricsItems[queryItem['item_id']][queryItemMetric]) {
                metricsItems[queryItem['item_id']][queryItemMetric] = Object.assign({}, timeObject);
              }
              metricsItems[queryItem['item_id']][queryItemMetric][time] = queryItem[queryItemMetric] !== null
                ? +queryItem[queryItemMetric]
                : null;
            }
          }
        }
      } else {
        metricsItems = {};
        for (const queryItem of query) {
          if (queryItem['item_id'] === '') {
            continue;
          }
          let timePoint = {};
          const time = new Date(queryItem['newtime']).toISOString();
          for (const queryItemMetric in queryItem) {
            if (!['item_id', 'newtime', 'agent_id'].includes(queryItemMetric)) {
              timePoint[queryItemMetric] = queryItem[queryItemMetric] !== null
                ? +queryItem[queryItemMetric]
                : null;
            }
          }
          if (!metricsItems[queryItem['item_id']]) {
            metricsItems[queryItem['item_id']] = {
              [time]: timePoint,
            };
          } else {
            metricsItems[queryItem['item_id']][time] = timePoint;
          }
        }
      }
      this.debugLog(`Structuring lasted: ${(Date.now() - startTime) / 1000} secs.`);

      // filter data
      const startTimestampISO = new Date(startTimestamp * 1000).toISOString();
      for (const itemId in metricsItems) {
        if (separately) {
          for (const metric in metricsItems[itemId]) {
            if (metricsItems[itemId][metric][startTimestampISO] === null) {
              delete metricsItems[itemId][metric][startTimestampISO];
            }
          }
        } else {
          if (metricsItems[itemId][startTimestampISO] === null) {
            delete metricsItems[itemId][startTimestampISO];
          }
        }
      }

      if (heartbeat) {
        startTime = Date.now();
        Heartbeat.checkData(separately, metricsItems, interval, this.min5minutesInterval, itemSpecification);
        this.debugLog(`Heartbeat lasted: ${(Date.now() - startTime) / 1000} secs.`);
      }
      return metricsItems;
    } else {
      return {};
    }
  }

  async getValueByOperator(
    metric: string,
    operator: string,
    value: number,
    any: boolean = false,
    start: TimestampInSeconds,
    end: TimestampInSeconds,
    overrideInterval?: Interval
  ): Promise<IMetricSimpleItem> {
    let op: string;
    let fn: string;
    switch (operator) {
      case "gt":
        op = ">";
        fn = any ? 'max' : 'min';
        break;
      case "lt":
        op = "<";
        fn = any ? 'min' : 'max';
        break;
      case "ge":
        op = ">=";
        fn = any ? 'max' : 'min';
        break;
      case "le":
        op = "<=";
        fn = any ? 'min' : 'max';
        break;
      case "eq":
        op = "=";
        fn = 'avg';
        break;
    }
    if (!this.initialized) {
      await this.init();
    }
    let interval = this.getInterval(start, end);
    if (overrideInterval !== undefined) {
      interval = overrideInterval;
    }
    return this.valuesOverWindow(metric, fn, start, end, interval, " where subquery.mValue " + op + " '" + value + "'");
  }

  /** Each item's statistic of one metric over the window in one grouped read, no threshold; an item without samples has no entry. */
  async getWindowStatistic(
    metric: string,
    fn: WindowAggregate,
    start: TimestampInSeconds,
    end: TimestampInSeconds,
    overrideInterval?: Interval
  ): Promise<IMetricSimpleItem> {
    if (!this.initialized) {
      await this.init();
    }
    let interval = overrideInterval !== undefined ? overrideInterval : this.getInterval(start, end);
    // an average reads the 5-minute points, as aggregates() does
    if (fn === ExporterValuesEnum.avg && interval === Metric.INTERVAL_1_M) {
      interval = Metric.INTERVAL_5_M;
    }
    return this.valuesOverWindow(metric, fn, start, end, interval, '');
  }

  private async valuesOverWindow(
    metric: string,
    fn: string,
    start: TimestampInSeconds,
    end: TimestampInSeconds,
    interval: number,
    where: string
  ): Promise<IMetricSimpleItem> {
    if (!this.initialized) {
      await this.init();
    }
    if (this.exists) {
      let unionQuery: string = '';
      let agentMappingIds: string = '';
      this.readInterval = interval === Metric.INTERVAL_1_M && Object.keys(this.structure).some((hwType) => this.min5minutesInterval.includes(hwType))
        ? Metric.INTERVAL_5_M
        : interval;

      for (const hwType in this.structure) {
        for (const subsystem in this.structure[hwType]) {
          if (!this.structure[hwType][subsystem].itemIds || (!this.structure[hwType][subsystem].tables && !this.structure[hwType][subsystem].agentTables)) {
            continue;
          }

          if (unionQuery.length !== 0) {
            unionQuery += ' UNION ';
          }

          let timeColumn: string = 'bucket';

          let performanceTables = this.structure[hwType][subsystem].tables;
          let agentTables = this.structure[hwType][subsystem].agentTables;

          let i = 0;
          let fTable: string = '';

          let transformedTables: boolean = false;

          if (!performanceTables && agentTables && Object.keys(agentTables).length > 0) {
            performanceTables = {
              [this.structure[hwType][subsystem].sourceTable]: []
            };
            transformedTables = true;
          }

          // if (!performanceTables && agentTables && Object.keys(agentTables).length > 0) {
          //   performanceTables = Object.assign({}, agentTables);
          //   this.structure[hwType][subsystem].itemIds = Object.values(this.structure[hwType][subsystem].agentMapping);
          //   agentTables = {};
          //   transformedTables = true;

          //   for (const itemId in this.structure[hwType][subsystem].agentMapping) {
          //     if (agentMappingIds.length > 0) {
          //       agentMappingIds += ', ';
          //     }
          //     agentMappingIds += `('${this.structure[hwType][subsystem].agentMapping[itemId]}', '${itemId}')`;
          //   }
          // }

          for (const performanceTable in this.sortObject(performanceTables)) {
            let table = await this.getTable(performanceTable, hwType, start, end, interval);

            if (i === 0) {
              unionQuery += `(SELECT DISTINCT(${table}.item_id) item_id, ${fn}("${metric}") as mValue${transformedTables ? `, map.agent_id` : ``} FROM ${table}`;

              //if (transformedTables) {
              //  unionQuery += ` INNER JOIN map ON map.agent_id = ${table}.item_id`;
              //}
              fTable = table;
            } else {
              unionQuery += ` LEFT JOIN ${table} ON ${table}.item_id = ${fTable}.item_id AND ${table}.bucket = ${fTable}.bucket`;
            }

            i++;
          }

          let dbArray = this.genIdsArray(hwType, subsystem);

          // If there are agent tables, we need to add them to the query
          if (agentTables && Object.keys(agentTables).length > 0) {
            for (const itemId in this.structure[hwType][subsystem].agentMapping) {
              if (agentMappingIds.length > 0) {
                agentMappingIds += ', ';
              }
              agentMappingIds += `('${this.structure[hwType][subsystem].agentMapping[itemId]}', '${itemId}')`;
            }

            let firstAgentTable: boolean = true;
            for (const agentTable in this.sortObject(agentTables)) {
              let table = await this.getTable(agentTable, hwType, start, end, interval);

              if (firstAgentTable) {
                unionQuery += ` LEFT JOIN map on map.item_id = ${fTable}.item_id LEFT JOIN ${table} ON ${table}.item_id = map.agent_id AND ${table}.bucket = ${fTable}.bucket AND ${table}.${timeColumn} >= '${new Date(start * 1000).toISOString()}' AND ${table}.${timeColumn} < '${new Date(end * 1000).toISOString()}'`;
                firstAgentTable = false;
              } else {
                unionQuery += ` LEFT JOIN ${table} ON ${table}.item_id = map.agent_id AND ${table}.bucket = ${fTable}.bucket AND ${table}.${timeColumn} >= '${new Date(start * 1000).toISOString()}' AND ${table}.${timeColumn} < '${new Date(end * 1000).toISOString()}'`;
              }
            }
          }

          unionQuery += ` WHERE ${fTable}.${timeColumn} >= '${new Date(start * 1000).toISOString()}' AND ${fTable}.${timeColumn} < '${new Date(end * 1000).toISOString()}' AND ${fTable}.item_id IN ${dbArray} GROUP BY ${transformedTables ? `${fTable}.item_id, map.item_id, agent_id` : `${fTable}.item_id`})`;
        }
      }

      if (agentMappingIds.length > 0) {
        unionQuery = `with map (agent_id, item_id) as (values ${agentMappingIds})\n` + unionQuery;
      }

      if (unionQuery === '') {
        return {};
      }

      const fnQuery = "select * from (" + unionQuery + ") as subquery" + where;

      let startTime = Date.now();

      //console.log(fnQuery);

      const query = await this.entityManager.query(fnQuery);

      this.debugLog(`Query lasted: ${(Date.now() - startTime) / 1000} secs.`);

      // structure data
      startTime = Date.now();

      let metricItems: IMetricSimpleItem = {};
      for (const queryItem of query) {
        metricItems[queryItem.item_id] = queryItem['mValue'] ?? queryItem['mvalue'];
      }

      this.debugLog(`Structuring lasted: ${(Date.now() - startTime) / 1000} secs.`);
      return metricItems;

    } else {
      return {};
    }
  }

  async genStructure(): Promise<boolean> {
    // ANY instead of IN – IN binds one parameter per id and fails over 65535
    let items: ObjectItem[] = await this.entityManager
      .getRepository(ObjectItem)
      .createQueryBuilder('object_items')
      .leftJoinAndSelect('object_items.hw_type_entity', 'hw_type_entity')
      .leftJoinAndSelect('object_items.parents', 'parents')
      .leftJoinAndSelect('parents._parent', '_parent')
      .where('object_items.item_id = ANY (:itemIds)', { itemIds: this.itemIds })
      .withDeleted()
      .getMany();

    //withDeleted
    if (this.withDeleted && items.length > 1) {
      const parents = [...new Set(items.flatMap((item) => item.parents.map((parent) => parent.parent)))];
      const hwTypes = [...new Set(items.map((item) => item.hw_type_entity.hw_type))];
      const subsystems = [...new Set(items.map((item) => item.subsystem))];

      let deletedItems = await this.entityManager
        .getRepository(ObjectItem)
        .createQueryBuilder('object_items')
        .leftJoinAndSelect('object_items.hw_type_entity', 'hw_type_entity')
        .innerJoinAndSelect('object_items.parents', 'parents')
        .leftJoinAndSelect('parents._parent', '_parent')
        .where('object_items.hw_type = ANY (:hwTypes)', { hwTypes })
        .andWhere('object_items.subsystem = ANY (:subsystems)', { subsystems })
        .andWhere('parents.parent = ANY (:parents)', { parents })
        .andWhere('object_items.deletedAt IS NOT NULL')
        .withDeleted()
        .getMany();

      // ACL: deleted siblings are found by parent, not requested, so filter them here. Rated by hw_type / subsystem
      // (rate() doesn't see soft-deleted rows by id), i.e. a deleted item is visible with a class / hw type / subsystem grant.
      if (this.aclGroupIds && !ACLCheck.isEverythingGranted(this.aclGroupIds) && deletedItems.length > 0) {
        const ratings = await ACLCheck.rate(
          this.aclGroupIds,
          deletedItems.map((item) => ({ item_id: item.item_id, hw_type: item.hw_type, subsystem: item.subsystem }))
        );
        const allowedDeleted = new Set<string>();
        for (const rating of ACCESS_RATING.strict) {
          (ratings[rating] ?? []).forEach((entry) => allowedDeleted.add(entry.item_id));
        }
        deletedItems = deletedItems.filter((item) => allowedDeleted.has(item.item_id));
      }

      this.deletedIds = deletedItems.map((item) => item.item_id);

      items = items.concat(deletedItems);
      this.addItems(deletedItems.map((item) => item.item_id));
    }

    if (items.length === 0) {
      return false;
    }

    this.class = items[0].hw_type_entity.class;

    for (const item of items) {
      if (!this.structure) {
        this.structure = {
          [item.hw_type]: {
            [item.subsystem]: {
              itemIds: [item.item_id],
            },
          },
        };
      } else {
        if (!this.structure[item.hw_type]) {
          this.structure[item.hw_type] = {
            [item.subsystem]: {
              itemIds: [item.item_id],
            },
          };
        } else {
          if (!this.structure[item.hw_type][item.subsystem]) {
            this.structure[item.hw_type][item.subsystem] = {
              itemIds: [item.item_id],
            };
          } else {
            this.structure[item.hw_type][item.subsystem]['itemIds'].push(item.item_id);
          }
        }
      }
    }

    return true;
  }

  async init() {
    this.initialized = true;

    // check item
    const find = await this.genStructure();
    if (!find) {
      this.exists = false;
    } else {
      // check table & metric
      for (const hwType in this.structure) {
        for (const subsystem in this.structure[hwType]) {
          try {
            const table = 'metrics.metrics_' + hwType + '_' + subsystem;
            this.structure[hwType][subsystem]['sourceTable'] = table;
            let columns: string[] = [];
            try {
              const repository = getDataSource().getRepository(table);
              columns = repository.metadata.columns.map((column) => {
                return column.propertyName;
              });
            } catch (e) { }

            let repo2metrics: string[] = [];
            const table2 = 'metrics.metrics_' + hwType + '_' + subsystem + '_1';
            try {
              const repository2 = getDataSource().getRepository(table2);
              if (repository2) {
                repo2metrics = repository2.metadata.columns.map((column) => {
                  return column.propertyName;
                });
              }
            } catch (e) { } // skip only

            let unusedMetrics: string[] = [];
            for (const metric of this.metrics) {
              if (columns.includes(metric) || metric.endsWith('_max')) {
                if (!this.structure[hwType][subsystem].tables) {
                  this.structure[hwType][subsystem].tables = {
                    [table]: [metric],
                  };
                } else if ((!this.structure[hwType][subsystem].tables?.[table])) {
                  this.structure[hwType][subsystem].tables[table] = [metric];
                } else {
                  this.structure[hwType][subsystem].tables[table].push(metric);
                }
              } else {
                if (repo2metrics.includes(metric)) {
                  if (!this.structure[hwType][subsystem].tables) {
                    this.structure[hwType][subsystem].tables = {
                      [table2]: [metric],
                    };
                  }
                  else if (!this.structure[hwType][subsystem].tables?.[table2]) {
                    this.structure[hwType][subsystem].tables[table2] = [metric];
                  }
                  else {
                    this.structure[hwType][subsystem].tables[table2].push(metric);
                  }
                } else {
                  // if (this.excluded[hwType]) {
                  //   if (!this.excluded[hwType].includes(subsystem)) {
                  //     this.excluded[hwType].push(subsystem);
                  //   }
                  // } else {
                  //   this.excluded[hwType] = [subsystem];
                  // }
                  unusedMetrics.push(metric);
                }
              }
            }

            // agent metrics check
            if (unusedMetrics.length > 0) {
              const agentHwTypes: { hwType: string, table: string; }[] = [
                { hwType: 'linux', table: 'metrics.metrics_linux_server' },
                { hwType: 'linux', table: 'metrics.metrics_linux_server_1' },
                { hwType: 'as400', table: 'metrics.metrics_as400_server' },
                { hwType: 'windows', table: 'metrics.metrics_windows_server' },
              ];
              for (const agentHwType of agentHwTypes) {
                const mappedMetrics = getDataSource()
                  .getRepository(agentHwType.table)
                  .metadata.columns.map((column) => {
                    return column.propertyName;
                  });

                if (unusedMetrics.find(m => mappedMetrics.includes(m))) {
                  const agentMapping = await getDataSource().getRepository(AgentMapping).find({
                    relations: {
                      _agent: true
                    }, where: {
                      item_id: In(this.structure[hwType][subsystem].itemIds),
                    },
                    withDeleted: true
                  });

                  if (agentMapping.length > 0) {
                    if (!this.structure[hwType][subsystem].agentTables) {
                      this.structure[hwType][subsystem].agentTables = {};
                      this.structure[hwType][subsystem].agentMapping = {};
                    }
                    for (const agentMap of agentMapping) {
                      this.structure[hwType][subsystem].agentMapping[agentMap.item_id] = agentMap.agent_id;
                    }
                    if (agentMapping.find(m => m._agent.hw_type === agentHwType.hwType)) {
                      this.structure[hwType][subsystem].agentTables[agentHwType.table] = unusedMetrics.filter(m => mappedMetrics.includes(m));
                    }
                  }
                }
              }
            }

          } catch (e) {
            console.error('No repository for hw type: ' + hwType + ', subsystem: ' + subsystem);
          }
        }
      }
    }

    this.min5minutesInterval = MetricsWrapper.getMin5MinutesInterval();

    return this;
  }

  debugLog(text: string): void {
    if (this.debug) {
      console.log(`[MetricsDebugger] [${new Date().toISOString()}]: ${text}`);
    }
  }

  //fn last metrics need to have firstTAble defined!
  //if subsystem has two tables!
  private genMetricsQueryPart(hwType: string, subsystem: string, fn?: 'avg' | 'max' | 'sum' | 'last', firstTable?: string): string {
    let metrics = '';

    const tablesStructure = this.structure[hwType][subsystem].tables ?? {};
    const tables = tablesStructure ? Object.keys(tablesStructure) : [];

    let int: string = '';
    if (firstTable) {
      firstTable = firstTable.replace('metrics.', '');

      const intervalSplit = firstTable.split('_').pop() || '';
      if (intervalSplit && ['1m', '5m', '20m', '1h', '6h', '1d'].includes(intervalSplit)) {
        int = `_${intervalSplit}`;
      }
    }

    for (const [i, metric] of this.metrics.entries()) {
      let table = tables.find((table) => tablesStructure[table].includes(metric));
      if (!table) {
        // try to find in agent tables
        if (this.structure[hwType][subsystem].agentTables) {
          table = Object.keys(this.structure[hwType][subsystem].agentTables).find((t) => this.structure[hwType][subsystem].agentTables[t].includes(metric));
        }
      }

      if (table) {
        const tableMetric = `${table.replace('metrics.', '')}${int}."${metric}"`;
        if (fn) {
          metrics += `${fn}(${tableMetric}${fn === 'last' ? ', ' + firstTable + '.bucket' : ''}) as "${metric}"`;
        } else {
          metrics += `${tableMetric} as "${metric}"`;
        }
      } else {
        // fix QueryFailedError: each UNION query must have the same number of columns
        metrics += 'CAST(null AS float4) as "' + metric + '"';
      }

      if (i !== this.metrics.length - 1) {
        metrics += ', ';
      }
    }

    return metrics;
  }

  private genIdsArray(hwType: string, subsystem: string): string {
    let dbArray = "('', ";
    for (const [i, value] of this.structure[hwType][subsystem].itemIds.entries()) {
      if (i === this.structure[hwType][subsystem].itemIds.length - 1) {
        dbArray += "'" + value + "')";
      } else {
        dbArray += "'" + value + "',";
      }
    }

    if (dbArray === "('', ") {
      return "('')";
    }

    return dbArray;
  }

  private genAnyIdsArray(hwType: string, subsystem: string, excludeItemMap: Record<string, any> = {}): string {
    let dbArray = '(VALUES ';
    for (const [i, value] of this.structure[hwType][subsystem].itemIds.filter(v => !(v in excludeItemMap)).entries()) {
      if (i === this.structure[hwType][subsystem].itemIds.length - 1) {
        dbArray += "('" + value + "'))";
      } else {
        dbArray += "('" + value + "'),";
      }
    }

    if (dbArray === '(VALUES ') {
      return "(VALUES (''))";
    }

    return dbArray;
  }

  private genQueryTablePart(hwType: string, subsystem: string, metricInterval: MetricInterval, metrics: string, useBucket = false, transformed: boolean = false): string[] {
    let performanceTables = this.structure[hwType][subsystem].tables;

    let queryFromPart = '';
    let firstTable = '';
    for (const performanceTable in this.sortObject(performanceTables)) {
      let table = performanceTable + underscoreIntervalMap[metricInterval];
      if (queryFromPart.length !== 0) {
        queryFromPart += ` INNER JOIN ${table} ON ${table}.item_id = ${firstTable}.item_id AND ${firstTable}.bucket = ${table}.bucket`;
      }
      else {
        firstTable = table;

        //if (transformed) {
        //  queryFromPart = `SELECT distinct on (${firstTable}.item_id) agent_id, map.item_id${useBucket ? `, ${firstTable}.bucket` : ""}, ${metrics} FROM ${table}`;
        //  queryFromPart += ` INNER JOIN map ON map.agent_id = ${firstTable}.item_id`;
        //} else {
        queryFromPart = `SELECT distinct on (${firstTable}.item_id) ${firstTable}.item_id${useBucket ? `, ${firstTable}.bucket` : ""}, ${metrics} FROM ${table}`;
        //}

        // queryFromPart = `SELECT distinct on (${firstTable}.item_id) ${firstTable}.item_id${useBucket ? `, ${firstTable}.bucket` : ""}, ${metrics} FROM ${table}`;
      }
    }
    return [firstTable, queryFromPart];
  }

  private async getTable(table: string, hwType: string, start: number, end: number, interval?: number): Promise<string> {
    interval = interval ? interval : this.getInterval(start, end);
    return PerformanceBuilder.getTableByInterval(table, hwType, interval, this.min5minutesInterval);
  }

  public getInterval(start: TimestampInSeconds, end: TimestampInSeconds): number {
    return PerformanceBuilder.getInterval(start, end, { hwTypes: Object.keys(this.structure), min5minutesInterval: this.min5minutesInterval });
  }

  /**
   * The aggregate (in minutes) to read a window from — the single place that decides it.
   *
   * 1. by window length (skipped with `finest`, which starts from 1m),
   * 2. raised to the finest aggregate the retention still keeps for `start`,
   * 3. 1m → 5m when any of `hwTypes` has no 1m aggregate.
   */
  static getInterval(
    start: TimestampInSeconds,
    end: TimestampInSeconds,
    opts: { hwTypes?: string[]; finest?: boolean; min5minutesInterval?: string[] } = {},
  ): number {
    let interval = Metric.INTERVAL_1_M;
    if (!opts.finest) {
      const length = end - start;
      if (length >= 60 * 60 * 24 * 90) {
        interval = Metric.INTERVAL_1_D;
      } else if (length >= 60 * 60 * 24 * 14) {
        interval = Metric.INTERVAL_1_H;
      } else if (length >= 60 * 60 * 24 * 1.5) {
        interval = Metric.INTERVAL_20_M;
      } else if (length >= 60 * 60 * 6) {
        interval = Metric.INTERVAL_5_M;
      }
    }

    const monthInSeconds = 30 * 24 * 60 * 60;
    const age = Date.now() / 1000 - start;

    let tableInterval: number;
    if (age < retentionConfig['1m'] * monthInSeconds) {
      tableInterval = Metric.INTERVAL_1_M;
    } else if (age < retentionConfig['5m'] * monthInSeconds) {
      tableInterval = Metric.INTERVAL_5_M;
    } else if (age < retentionConfig['1h'] * monthInSeconds) {
      tableInterval = Metric.INTERVAL_1_H;
    } else if (age < retentionConfig['6h'] * monthInSeconds) {
      tableInterval = Metric.INTERVAL_6_H;
    } else {
      tableInterval = Metric.INTERVAL_1_D;
    }
    if (tableInterval > interval) {
      interval = tableInterval;
    }

    if (interval === Metric.INTERVAL_1_M && PerformanceBuilder.hasMin5Minutes(opts.hwTypes, opts.min5minutesInterval)) {
      interval = Metric.INTERVAL_5_M;
    }

    return interval;
  }

  /** Whether any of the hw types has no 1m aggregate. */
  static hasMin5Minutes(hwTypes: string[] = [], min5minutesInterval?: string[]): boolean {
    if (hwTypes.length === 0) {
      return false;
    }
    const min5 = min5minutesInterval ?? MetricsWrapper.getMin5MinutesInterval();
    return hwTypes.some((hwType) => min5.includes(hwType));
  }

  /**
   * Timeseries for TimeseriesRequestDTO.custom.netflow — not item based, reads
   * the netflow_agg_<source> aggregate matching the requested range.
   */
  async getNetflowTimeseries(request: TimeseriesRequestDTO, params: Pick<TimeseriesRequestParams, 'top' | 'order' | 'fixed' | 'interval'>): Promise<TimeseriesDTO> {
    return (await this.netflowTimeseries(request.custom.netflow, request.start, request.end, params.interval)).get(request, params);
  }

  /**
   * All netflow keys (uuids + property values) in the range — the item list
   * of a custom netflow graph, resolved when its page is generated.
   */
  async getNetflowItems(netflow: TimeseriesCustom['netflow'], start: TimestampInSeconds, end: TimestampInSeconds): Promise<NetflowItem[]> {
    return (await this.netflowTimeseries(netflow, start, end)).items(netflow, start, end);
  }

  private async netflowTimeseries(netflow: TimeseriesCustom['netflow'], start: TimestampInSeconds, end: TimestampInSeconds, overrideInterval?: number): Promise<NetflowTimeseries> {
    this.min5minutesInterval ??= MetricsWrapper.getMin5MinutesInterval();

    let interval: number = overrideInterval ?? this.getInterval(start, end);
    // netflow (LAN) is a min-5-minute technology, there is no _1m aggregate
    if (interval < Metric.INTERVAL_5_M) {
      interval = Metric.INTERVAL_5_M;
    }
    interval = NetflowTimeseries.capInterval(netflow, interval);

    const table = PerformanceBuilder.getTableByInterval(Metric.SCHEMA + NetflowTimeseries.sourceTable(netflow), HwTypeKey.NETFLOW, interval, this.min5minutesInterval);
    return new NetflowTimeseries(table, interval);
  }

  /**
   * The aggregate table to read `interval` from: `<table>_<suffix>`, where `table` is the base
   * name with schema (`metrics.metrics_<hw>_<subsystem>`, its `_1` second table, a netflow source…).
   * A 1m read of a hw type without a 1m aggregate goes to `_5m`.
   */
  static getTableByInterval(table: string, hwType: string, interval: number, min5minutesInterval?: string[]): string {
    if (interval === Metric.INTERVAL_1_M) {
      return PerformanceBuilder.hasMin5Minutes([hwType], min5minutesInterval) ? `${table}_5m` : `${table}_1m`;
    } else if (interval === Metric.INTERVAL_5_M) {
      return `${table}_5m`;
    } else if (interval === Metric.INTERVAL_20_M) {
      return `${table}_20m`;
    } else if (interval === Metric.INTERVAL_1_H) {
      return `${table}_1h`;
    } else if (interval === Metric.INTERVAL_6_H) {
      return `${table}_6h`;
    }
    return `${table}_1d`;
  }
}
