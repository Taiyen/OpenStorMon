import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@entity/objectItem.entity';
import { Architecture } from '@xormon/service/architecture/Architecture';
import { In, IsNull, Not } from 'typeorm';
import * as _Class from './Classes';
import { Database, IConfiguration, ISubsystemConfiguration, IMetric, ITechnology, San, Storage, Virtualization, Lan, Backup, Serversp, ICustomConfigurationTable, Tape } from './Classes';
import { getHwTypesByGranularity } from './granularity.helper';
import { MetricGranularity } from '@const/metricGranularity.constants';
import { ClassKey } from "@const/class.constants";;;
import { Heartbeat } from './Heartbeat';
import { Metric } from './Metric';
import { PerformanceBuilder } from './PerformanceBuilder';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { Bucket } from '../menu/menu/Top';
import { HwType } from '@entity/hwType.entity';
import { ExporterValuesEnum } from '@const/exporter.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { MetricTypeKey } from "./Definitions";
import { pingMetric } from "../../common/elements/alert.elements";
import { findInSchema } from "../../entity/metrics/CustomSchema";
import { CustomTableDataElement } from "@common/elements/reportItem.elements";
import { CustomTable } from "../../entity/customTable.entity";

interface IMetricItemTimeseriesItem {
  [time: string]: number | string;
}
interface IMetricItemMetric {
  [metric: string]: IMetricItemTimeseriesItem;
}
interface IMetricItemSingleMetric {
  [metric: string]: number | string;
}
interface IMetricItemAvgMaxMetric {
  [metric: string]: {
    avg: number;
    max: number;
  };
}
export interface IMetricItem {
  [item_id: string]: IMetricItemMetric;
}
interface ISingleMetricItem {
  [item_id: string]: { [time: string]: { [metric: string]: number | string; }; };
}
export interface ILastMetricItem {
  [item_id: string]: IMetricItemSingleMetric;
}
export interface IAvgMaxMetricItem {
  [item_id: string]: IMetricItemAvgMaxMetric;
}
export interface ISumMetricItem {
  [item_id: string]: IMetricItemSingleMetric;
}

interface MetricItemStructure {
  metrics?: string[];
  itemIds: string[];
}

interface SubsystemStructure {
  [subsystem: string]: MetricItemStructure;
}

interface HwTypeStructure {
  [hwType: string]: SubsystemStructure;
}

interface MaxMetric {
  [hw_type: string]: {
    [subsystem: string]: string[];
  };
}

interface IExcluded {
  [hwType: string]: string[];
}

interface ParentType {
  label: string;
  subsystem: string;
  hasPage: boolean;
}

interface IItemIdSpecification {
  [item_id: string]: {
    hw_type: string;
    subsystem: string;
  };
}

export type MetricExclude = 'alerting' | 'customGroup' | 'exporter' | 'reporter' | 'dashboard_graph';

// declared keeps the raw (pre-default) definition, so a stated value can be told apart from a default
export interface MetricSource {
  definition: IMetric;
  declared: Readonly<Partial<IMetric>>;
  origin: 'metrics' | 'page';
}

export class MetricsWrapper {

  private uuids: string[] = [];
  private structure: HwTypeStructure = {};
  private metrics: string[];
  private class: string;
  private initialized: boolean = false;
  private exists: boolean = true;
  private entityManager = getDataSource();
  private excluded: IExcluded = {};
  private debug: boolean = false;
  private deletedIds: string[] = [];
  public withDeleted: boolean = false;

  constructor(metrics: string[], items?: string[]) {
    this.metrics = metrics;
    this.uuids = items ? items : [];
  }

  genMetricsQueryPart(hwType: string, subsystem: string, fn?: 'avg' | 'max' | 'sum' | 'last'): string {
    let metrics = '';

    for (const [i, metric] of this.metrics.entries()) {
      if (this.structure[hwType][subsystem].metrics.includes(metric)) {
        if (fn) {
          metrics += `${fn}("${metric}"${fn === 'last' ? ', bucket' : ''}) as "${metric}"`;
        } else {
          metrics += `"${metric}" as "${metric}"`;
        }
      } else {
        // fix QueryFailedError: each UNION query must have the same number of columns
        metrics += 'CAST(null AS float4) as "' + metric + '"';
      }

      if (i !== this.metrics.length - 1) {
        metrics += ", ";
      }
    }

    return metrics;
  }

  genIdsArray(hwType: string, subsystem: string): string {
    let dbArray = '(\'\', ';
    for (const [i, value] of this.structure[hwType][subsystem].itemIds.entries()) {
      if (i === this.structure[hwType][subsystem].itemIds.length - 1) {
        dbArray += "'" + value + "')";
      } else {
        dbArray += "'" + value + "',";
      }
    }

    return dbArray;
  }

  getDeletedIds(): string[] {
    return this.deletedIds;
  }

  setDebug(): void {
    this.debug = true;
  }

  debugLog(text: string): void {
    if (this.debug) {
      console.log(`[MetricsDebugger] [${new Date().toISOString()}]: ${text}`);
    }
  }

  isStorage(): boolean {
    return this.class !== undefined && this.class === 'storage';
  }

  getClass(): string {
    return this.class;
  }

  getHwTypes(): string[] {
    return Object.keys(this.structure);
  }

  async init() {
    this.initialized = true;

    // check item
    const find = await this.findItemsProps();

    if (!find) {
      this.exists = false;
      return false;
    }

    // check table & metric
    for (const hwType in this.structure) {
      for (const subsystem in this.structure[hwType]) {
        try {
          const repository = getDataSource().getRepository('metrics.metrics_' + hwType + '_' + subsystem);
          const columns = repository.metadata.columns.map((column) => {
            return column.propertyName;
          });

          for (const metric of this.metrics) {
            if (columns.includes(metric) || metric.endsWith("_max")) {
              if (!this.structure[hwType][subsystem].metrics) {
                this.structure[hwType][subsystem].metrics = [metric];
              } else {
                this.structure[hwType][subsystem].metrics.push(metric);
              }
            } else {
              if (this.excluded[hwType]) {
                if (!this.excluded[hwType].includes(subsystem)) {
                  this.excluded[hwType].push(subsystem);
                }
              } else {
                this.excluded[hwType] = [subsystem];
              }
            }

          }
        } catch (e) {
          console.error('No repository for hw type: ' + hwType + ', subsystem: ' + subsystem);
        }
      }
    }

    return true;
  }

  addItem(item_id: string) {
    this.uuids.push(item_id);
  }

  async findItemsProps(): Promise<boolean> {
    const items = this.uuids.length > 65535
      ?
      await this.entityManager.getRepository(ObjectItem)
        .createQueryBuilder('object_items')
        .where('object_items.item_id = ANY (:itemIds)', { itemIds: this.uuids })
        .leftJoinAndSelect("object_items.hw_type_entity", "hw_type_entity")
        .getMany()
      :
      await this.entityManager.getRepository(ObjectItem).find({
        where: {
          item_id: In(this.uuids)
        },
        relations: {
          hw_type_entity: true,
          parents: {
            _parent: true
          }
        }
      });

    //withDeleted
    if (this.withDeleted && items.length > 1) {
      let parents = (items.map(item => item.parents.map(parent => parent.parent))).flat();
      parents = parents.filter((value, index) => parents.indexOf(value) === index);

      const deletedItems = await this.entityManager.getRepository(ObjectItem).find({
        where: {
          hw_type: In(items.map(item => item.hw_type_entity.hw_type)),
          subsystem: In(items.map(item => item.subsystem)),
          parents: {
            _parent: In(parents),
          },
          deletedAt: Not(IsNull())
        },
        relations: {
          hw_type_entity: true,
          parents: {
            _parent: true
          },
        },
        withDeleted: true
      });

      this.deletedIds = deletedItems.map(item => item.item_id);

      items.push(...deletedItems);

      deletedItems.map(item => this.addItem(item.item_id));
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
              'itemIds': [item.item_id]
            }
          }
        };
      } else {
        if (!this.structure[item.hw_type]) {
          this.structure[item.hw_type] = {
            [item.subsystem]: {
              'itemIds': [item.item_id]
            }
          };
        } else {
          if (!this.structure[item.hw_type][item.subsystem]) {
            this.structure[item.hw_type][item.subsystem] = {
              'itemIds': [item.item_id]
            };
          } else {
            this.structure[item.hw_type][item.subsystem]['itemIds'].push(item.item_id);
          }
        }
      }
    }

    return true;
  }

  async getDataFromTable(start: number, end: number, separately: boolean = true, heartbeat: boolean = false, overrideInterval?: 1 | 5 | 60 | 360 | 1440): Promise<IMetricItem | ISingleMetricItem | {}> {
    if (!this.initialized) {
      await this.init();
    }
    if (this.exists) {
      const hwTypes = Object.keys(this.structure);
      let min5minutesInterval = MetricsWrapper.getMin5MinutesInterval();
      let interval: number = overrideInterval ?? PerformanceBuilder.getInterval(start, end, { hwTypes, min5minutesInterval });
      let unionQuery: string = '';
      let itemSpecification: IItemIdSpecification = {};

      if (interval === Metric.INTERVAL_1_M && PerformanceBuilder.hasMin5Minutes(hwTypes, min5minutesInterval)) {
        interval = Metric.INTERVAL_5_M;
      }

      for (const hwType in this.structure) {
        for (const subsystem in this.structure[hwType]) {
          if (!this.structure[hwType][subsystem].itemIds || !this.structure[hwType][subsystem].metrics) {
            continue;
          }
          const table = MetricsWrapper.tableFor(hwType, subsystem, interval, min5minutesInterval);
          let timeColumn: string = 'bucket';

          let dbArray = '(\'\', ';
          for (const [i, value] of this.structure[hwType][subsystem].itemIds.entries()) {
            itemSpecification[value] = {
              hw_type: hwType,
              subsystem: subsystem,
            };
            if (i === this.structure[hwType][subsystem].itemIds.length - 1) {
              dbArray += "'" + value + "')";
            } else {
              dbArray += "'" + value + "',";
            }
          }

          let metrics = this.genMetricsQueryPart(hwType, subsystem);

          if (unionQuery.length === 0) {
            unionQuery +=
              '(SELECT ' + timeColumn + ' as newTime, ' +
              metrics +
              ', item_id FROM ' +
              table +
              " WHERE " + timeColumn + " >= '" +
              new Date(start * 1000).toISOString() +
              "' AND " + timeColumn + " < '" +
              new Date(end * 1000).toISOString() +
              "' AND item_id IN " +
              dbArray +
              ')';
          } else {
            unionQuery +=
              'UNION (SELECT ' + timeColumn + ' as newTime, ' +
              metrics +
              ', item_id FROM ' +
              table +
              " WHERE " + timeColumn + " >= '" +
              new Date(start * 1000).toISOString() +
              "' AND " + timeColumn + " < '" +
              new Date(end * 1000).toISOString() +
              "' AND item_id IN " +
              dbArray +
              ')';
          }
        }
      }

      //this.setDebug();

      let startTime = Date.now();
      const query = await this.entityManager.query(unionQuery);
      this.debugLog(`Query lasted: ${(Date.now() - startTime) / 1000} secs.`);

      // structure data
      startTime = Date.now();

      let timeObject: { [time: string]: number; } = {};
      const startTimestamp = Math.floor(start - (start % (60 * interval)));
      for (let timestamp = startTimestamp; timestamp < end; timestamp += (interval * 60)) {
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
            if (!['item_id', 'newtime'].includes(queryItemMetric)) {
              if (!metricsItems[queryItem['item_id']][queryItemMetric]) {
                metricsItems[queryItem['item_id']][queryItemMetric] = Object.assign({}, timeObject);
              }
              // Preserve string values for varchar columns like drive_cartridge_name
              const value = queryItem[queryItemMetric];
              if (typeof value === 'string' && isNaN(+value)) {
                metricsItems[queryItem['item_id']][queryItemMetric][time] = value;
              } else {
                metricsItems[queryItem['item_id']][queryItemMetric][time] = +value;
              }

              // if (!metricsItems[queryItem['item_id']][queryItemMetric]) {
              //   metricsItems[queryItem['item_id']][queryItemMetric] = {
              //     [time]: queryItem[queryItemMetric]
              //   }
              // } else {
              //   metricsItems[queryItem['item_id']][queryItemMetric][time] = queryItem[queryItemMetric];
              // }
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
            if (!['item_id', 'newtime'].includes(queryItemMetric)) {
              // Check if value is a string that should not be converted to number
              const value = queryItem[queryItemMetric];
              if (typeof value === 'string' && isNaN(+value)) {
                // Keep as string for non-numeric values like drive_cartridge_name
                timePoint[queryItemMetric] = value;
              } else {
                // Convert to number for numeric metrics
                timePoint[queryItemMetric] = +value;
              }
            }
          }
          if (!metricsItems[queryItem['item_id']]) {
            metricsItems[queryItem['item_id']] = {
              [time]: timePoint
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

      // manual gapfill
      // startTime = Date.now();
      // let timeKeys:string[] = [];
      // for (let timestamp = Math.floor(start - (start % (60 * interval)) + (interval*60)); timestamp < end; timestamp+=(interval*60)) {
      //   timeKeys.push(new Date(timestamp * 1000).toISOString());
      // }
      // if (separately) {
      //     for (const itemId in metricsItems) {
      //       for (const metric in metricsItems[itemId]) {
      //         // gapfill
      //         timeKeys.forEach(timeKey => {
      //           if (!metricsItems[itemId][metric][timeKey]) {
      //             metricsItems[itemId][metric][timeKey] = null;
      //           }
      //         })
      //         // resort
      //         metricsItems[itemId][metric] = Object.keys(metricsItems[itemId][metric]).sort().reduce(function (result, key) {
      //           result[key] = metricsItems[itemId][metric][key];
      //           return result;
      //         }, {});
      //       }
      //     }
      //   } else {
      //     for (const itemId in metricsItems) {
      //       timeKeys.forEach(timeKey => {
      //         if (!metricsItems[itemId][timeKey]) {
      //           metricsItems[itemId][timeKey] = null;
      //         }
      //       })
      //     }
      //   }
      // this.debugLog(`Manual gapfill & sorting lasted: ${(Date.now() - startTime) / 1000} secs.`);

      //This may not be its final place, thats up for a debate, but it can live here for now.
      //Right now there is a compromise being made => this solution makes the code more maintainable and possibly readable,
      //but the structure has to be looped through all over again
      //console.log(metricsItems);
      if (heartbeat) {
        startTime = Date.now();
        Heartbeat.checkData(separately, metricsItems, interval, min5minutesInterval, itemSpecification);
        //metricsItems = Heartbeat.checkData(separately, metricsItems);
        this.debugLog(`Heartbeat lasted: ${(Date.now() - startTime) / 1000} secs.`);
      }
      return metricsItems;
    } else {
      return {};
    }
  }

  async getDataAggregateFromTable(start: number, end: number, type: ExporterValuesEnum.avg | ExporterValuesEnum.max | ExporterValuesEnum.last, overrideInterval?: 1 | 5 | 60 | 360 | 1440): Promise<IMetricItem | ISingleMetricItem | {}> {
    if (!this.initialized) {
      await this.init();
    }
    if (this.exists) {
      const hwTypes = Object.keys(this.structure);
      let min5minutesInterval = MetricsWrapper.getMin5MinutesInterval();
      let interval: number = overrideInterval ?? PerformanceBuilder.getInterval(start, end, { hwTypes, min5minutesInterval });
      let unionQuery: string = '';
      let itemSpecification: IItemIdSpecification = {};

      if (interval === Metric.INTERVAL_1_M && (type === ExporterValuesEnum.avg || PerformanceBuilder.hasMin5Minutes(hwTypes, min5minutesInterval))) {
        interval = Metric.INTERVAL_5_M;
      }

      for (const hwType in this.structure) {
        for (const subsystem in this.structure[hwType]) {
          if (!this.structure[hwType][subsystem].itemIds || !this.structure[hwType][subsystem].metrics) {
            continue;
          }
          const table = MetricsWrapper.tableFor(hwType, subsystem, interval, min5minutesInterval);
          let timeColumn: string = 'bucket';

          let dbArray = '(\'\', ';
          for (const [i, value] of this.structure[hwType][subsystem].itemIds.entries()) {
            itemSpecification[value] = {
              hw_type: hwType,
              subsystem: subsystem,
            };
            if (i === this.structure[hwType][subsystem].itemIds.length - 1) {
              dbArray += "'" + value + "')";
            } else {
              dbArray += "'" + value + "',";
            }
          }

          let metrics = this.genMetricsQueryPart(hwType, subsystem);

          if (unionQuery.length === 0) {
            unionQuery +=
              '(SELECT ' + timeColumn + ' as newTime, ' +
              metrics +
              ', item_id FROM ' +
              table +
              " WHERE " + timeColumn + " >= '" +
              new Date(start * 1000).toISOString() +
              "' AND " + timeColumn + " < '" +
              new Date(end * 1000).toISOString() +
              "' AND item_id IN " +
              dbArray +
              ')';
          } else {
            unionQuery +=
              'UNION (SELECT ' + timeColumn + ' as newTime, ' +
              metrics +
              ', item_id FROM ' +
              table +
              " WHERE " + timeColumn + " >= '" +
              new Date(start * 1000).toISOString() +
              "' AND " + timeColumn + " < '" +
              new Date(end * 1000).toISOString() +
              "' AND item_id IN " +
              dbArray +
              ')';
          }
        }
      }

      unionQuery = "CREATE TEMP TABLE temp_metrics_data AS " + unionQuery + "; ";
      const aggregateQuery = type === ExporterValuesEnum.last
        ? `SELECT DISTINCT ON (item_id) * FROM temp_metrics_data ORDER BY item_id, newTime DESC;`
        : `SELECT item_id,${this.metrics.map(metric => `${type}(${metric}) as ${metric}`).join(", ")} FROM temp_metrics_data GROUP BY item_id;`;
      //this.setDebug();

      let startTime = Date.now();

      //start transaction
      let query = [];
      const qr = this.entityManager.createQueryRunner();
      await qr.connect();
      await qr.startTransaction();
      try {
        await qr.query("DROP TABLE IF EXISTS temp_metrics_data;");
        await qr.query(unionQuery);
        query = await qr.query(aggregateQuery);
        await qr.commitTransaction();
      } catch (error) {
        await qr.rollbackTransaction();
        throw error;
      } finally {
        await qr.release();
      }

      this.debugLog(`Query lasted: ${(Date.now() - startTime) / 1000} secs.`);

      // structure data
      startTime = Date.now();

      let from_to = type === ExporterValuesEnum.last
        ? new Date(end * 1000).toISOString()
        : new Date(start * 1000).toISOString() + "/" + new Date(end * 1000).toISOString();

      let metricsItems: IMetricItem = {};
      for (const queryItem of query) {
        if (queryItem['item_id'] === '') {
          continue;
        }
        if (!metricsItems[queryItem['item_id']]) {
          metricsItems[queryItem['item_id']] = {};
        }
        if (type === ExporterValuesEnum.last) {
          if (queryItem['newTime']) {
            from_to = new Date(queryItem['newTime']).toISOString();
          } else if (queryItem['newtime']) {
            from_to = new Date(queryItem['newtime']).toISOString();
          }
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
    } else {
      return {};
    }
  }

  async getMaxFromTable(start: number, end: number, overrideInterval?: 1 | 5 | 60 | 360 | 1440): Promise<IMetricItem | {}> {
    return this.getDataAggregateFromTable(start, end, ExporterValuesEnum.max, overrideInterval);
  }

  async getAvgFromTable(start: number, end: number, overrideInterval?: 1 | 5 | 60 | 360 | 1440): Promise<IMetricItem | {}> {
    return this.getDataAggregateFromTable(start, end, ExporterValuesEnum.avg, overrideInterval);
  }

  //TODO: get only last interval values, its just for export so i dont really care for the performance right now, but will change it later
  async getLastFromTable(start: number, end: number, overrideInterval?: 1 | 5 | 60 | 360 | 1440): Promise<IMetricItem | {}> {
    return this.getDataAggregateFromTable(start, end, ExporterValuesEnum.last, overrideInterval);
  }

  async getLastHourValueFromTable(): Promise<ILastMetricItem | {}> {
    if (!this.initialized) {
      await this.init();
    }
    if (this.exists) {
      let unionQuery: string = '';

      for (const hwType in this.structure) {
        for (const subsystem in this.structure[hwType]) {

          if (!this.structure[hwType][subsystem].itemIds || !this.structure[hwType][subsystem].metrics) {
            continue;
          }

          let dbArray = '(\'\', ';
          for (const [i, value] of this.structure[hwType][subsystem].itemIds.entries()) {
            if (i === this.structure[hwType][subsystem].itemIds.length - 1) {
              dbArray += "'" + value + "')";
            } else {
              dbArray += "'" + value + "',";
            }
          }

          let metrics = this.genMetricsQueryPart(hwType, subsystem, 'avg');

          if (unionQuery.length === 0) {
            unionQuery +=
              '(SELECT distinct on (item_id) item_id, ' +
              metrics +
              ' FROM ' +
              Metric.SCHEMA +
              'metrics_' +
              hwType +
              '_' +
              subsystem +
              "_5m WHERE bucket > now () - INTERVAL '1 hour' and item_id in " +
              dbArray +
              ' GROUP BY item_id ORDER BY item_id DESC) ';
          } else {
            unionQuery +=
              'UNION (SELECT distinct on (item_id) item_id, ' +
              metrics +
              ' FROM ' +
              Metric.SCHEMA +
              'metrics_' +
              hwType +
              '_' +
              subsystem +
              "_5m WHERE bucket > now () - INTERVAL '1 hour' and item_id in " +
              dbArray +
              ' GROUP BY item_id ORDER BY item_id DESC) ';
          }
        }
      }
      const query = await this.entityManager.query(unionQuery);
      //console.log(unionQuery);

      let metricsItems: ILastMetricItem = {};
      for (const queryItem of query) {
        if (!metricsItems[queryItem['item_id']]) {
          metricsItems[queryItem['item_id']] = {};
        }
        for (const queryItemMetric in queryItem) {
          if (!['item_id', 'time', 'bucket'].includes(queryItemMetric)) {
            if (!metricsItems[queryItem['item_id']][queryItemMetric]) {
              metricsItems[queryItem['item_id']][queryItemMetric] = queryItem[queryItemMetric];
            }
          }
        }
      }
      return metricsItems;
    } else {
      return {};
    }
  }

  async getAvgAndMax(interval: number, bucket?: Bucket): Promise<IAvgMaxMetricItem | {}> {
    if (!this.initialized) {
      await this.init();
    }
    if (this.exists) {

      bucket = bucket === undefined
        ? interval >= 129600 ? '1d' : '1h'
        : bucket;

      const days = interval / (60 * 24);

      let unionQuery: string = '';

      for (const hwType in this.structure) {
        for (const subsystem in this.structure[hwType]) {

          if (!this.structure[hwType][subsystem].itemIds || !this.structure[hwType][subsystem].metrics) {
            continue;
          }

          let dbArray = this.genIdsArray(hwType, subsystem);

          let metrics = '';
          for (const [i, metric] of this.metrics.entries()) {
            if (this.structure[hwType][subsystem].metrics.includes(metric)) {
              metrics += `avg("${metric}") as "${metric}_avg", `;
              metrics += `max("${metric}") as "${metric}_max"`;
            } else {
              // fix QueryFailedError: each UNION query must have the same number of columns
              metrics += 'CAST(null AS float4) as "' + metric + '_avg",';
              metrics += 'CAST(null AS float4) as "' + metric + '_max"';
            }

            if (i !== this.metrics.length - 1) {
              metrics += ", ";
            }
          }

          if (unionQuery.length === 0) {
            unionQuery +=
              '(SELECT distinct on (item_id) item_id, ' +
              metrics +
              ' FROM ' +
              Metric.SCHEMA +
              'metrics_' +
              hwType +
              '_' +
              subsystem +
              "_" + bucket + " WHERE bucket > now () - INTERVAL '" + days + " days' and item_id in " +
              dbArray +
              ' GROUP BY item_id ORDER BY item_id DESC) ';
          } else {
            unionQuery +=
              'UNION (SELECT distinct on (item_id) item_id, ' +
              metrics +
              ' FROM ' +
              Metric.SCHEMA +
              'metrics_' +
              hwType +
              '_' +
              subsystem +
              "_" + bucket + " WHERE bucket > now () - INTERVAL '" + days + " days' and item_id in " +
              dbArray +
              ' GROUP BY item_id ORDER BY item_id DESC) ';
          }
        }
      }
      const query = await this.entityManager.query(unionQuery);

      let metricsItems: IAvgMaxMetricItem = {};
      for (const queryItem of query) {
        if (!metricsItems[queryItem['item_id']]) {
          metricsItems[queryItem['item_id']] = {};
        }
        for (const queryItemMetric in queryItem) {
          if (!['item_id', 'time', 'bucket'].includes(queryItemMetric)) {
            const realMetric = queryItemMetric.replace("_avg", "").replace("_max", "");
            const type = queryItemMetric.replace(realMetric + "_", "");
            if (!metricsItems[queryItem['item_id']][realMetric]) {
              metricsItems[queryItem['item_id']][realMetric] = {
                avg: type === 'avg' ? queryItem[queryItemMetric] : null,
                max: type === 'max' ? queryItem[queryItemMetric] : null,
              };
            } else {
              metricsItems[queryItem['item_id']][realMetric][type] = queryItem[queryItemMetric];
            }
          }
        }
      }
      return metricsItems;
    } else {
      return {};
    }
  }

  async getAvgAndMaxByTime(start: number, end: number): Promise<IAvgMaxMetricItem | {}> {
    if (!this.initialized) {
      await this.init();
    }
    if (this.exists) {

      let unionQuery: string = '';

      const startTs = new Date(start * 1000).toISOString();
      const endTs = new Date(end * 1000).toISOString();

      for (const hwType in this.structure) {
        for (const subsystem in this.structure[hwType]) {

          if (!this.structure[hwType][subsystem].itemIds || !this.structure[hwType][subsystem].metrics) {
            continue;
          }

          const table = MetricsWrapper.tableFor(hwType, subsystem, PerformanceBuilder.getInterval(start, end, { hwTypes: [hwType] }));

          let dbArray = this.genIdsArray(hwType, subsystem);

          let metrics = '';
          for (const [i, metric] of this.metrics.entries()) {
            if (this.structure[hwType][subsystem].metrics.includes(metric)) {
              metrics += `avg("${metric}") as "${metric}_q_avg", `;
              metrics += `max("${metric}") as "${metric}_q_max"`;
            } else {
              // fix QueryFailedError: each UNION query must have the same number of columns
              metrics += 'CAST(null AS float4) as "' + metric + '_q_avg",';
              metrics += 'CAST(null AS float4) as "' + metric + '_q_max"';
            }

            if (i !== this.metrics.length - 1) {
              metrics += ", ";
            }
          }

          if (unionQuery.length === 0) {
            unionQuery +=
              '(SELECT distinct on (item_id) item_id, ' +
              metrics +
              ' FROM ' +
              table +
              " WHERE bucket > '" + startTs + "' AND bucket < '" + endTs + "' AND item_id IN " +
              dbArray +
              ' GROUP BY item_id ORDER BY item_id DESC) ';
          } else {
            unionQuery +=
              'UNION (SELECT distinct on (item_id) item_id, ' +
              metrics +
              ' FROM ' +
              table +
              " WHERE bucket > '" + startTs + "' AND bucket < '" + endTs + "' AND item_id IN " +
              dbArray +
              ' GROUP BY item_id ORDER BY item_id DESC) ';
          }
        }
      }
      const query = await this.entityManager.query(unionQuery);

      let metricsItems: IAvgMaxMetricItem = {};
      for (const queryItem of query) {
        if (!metricsItems[queryItem['item_id']]) {
          metricsItems[queryItem['item_id']] = {};
        }
        for (const queryItemMetric in queryItem) {
          if (!['item_id', 'time', 'bucket'].includes(queryItemMetric)) {
            const realMetric = queryItemMetric.replace("_q_avg", "").replace("_q_max", "");
            const type = queryItemMetric.replace(realMetric + "_q_", "");
            if (!metricsItems[queryItem['item_id']][realMetric]) {
              metricsItems[queryItem['item_id']][realMetric] = {
                avg: type === 'avg' ? queryItem[queryItemMetric] : null,
                max: type === 'max' ? queryItem[queryItemMetric] : null,
              };
            } else {
              metricsItems[queryItem['item_id']][realMetric][type] = queryItem[queryItemMetric];
            }
          }
        }
      }
      return metricsItems;
    } else {
      return {};
    }
  }

  async getSumByTime(start: number, end: number): Promise<IMetricItemSingleMetric | {}> {
    if (!this.initialized) {
      await this.init();
    }
    if (this.exists) {

      let unionQuery: string = '';

      const startTs = new Date(start * 1000).toISOString();
      const endTs = new Date(end * 1000).toISOString();

      for (const hwType in this.structure) {
        for (const subsystem in this.structure[hwType]) {

          if (!this.structure[hwType][subsystem].itemIds || !this.structure[hwType][subsystem].metrics) {
            continue;
          }

          const table = MetricsWrapper.tableFor(hwType, subsystem, PerformanceBuilder.getInterval(start, end, { hwTypes: [hwType] }));

          let dbArray = this.genIdsArray(hwType, subsystem);
          let metrics = this.genMetricsQueryPart(hwType, subsystem, 'sum');


          if (unionQuery.length === 0) {
            unionQuery +=
              '(SELECT distinct on (item_id) item_id, ' +
              metrics +
              ' FROM ' +
              table +
              " WHERE bucket > '" + startTs + "' AND bucket < '" + endTs + "' AND item_id IN " +
              dbArray +
              ' GROUP BY item_id ORDER BY item_id DESC) ';
          } else {
            unionQuery +=
              'UNION (SELECT distinct on (item_id) item_id, ' +
              metrics +
              ' FROM ' +
              table +
              " WHERE bucket > '" + startTs + "' AND bucket < '" + endTs + "' AND item_id IN " +
              dbArray +
              ' GROUP BY item_id ORDER BY item_id DESC) ';
          }
        }
      }
      const query = await this.entityManager.query(unionQuery);

      let metricsItems: ISumMetricItem = {};
      for (const queryItem of query) {
        if (!metricsItems[queryItem['item_id']]) {
          metricsItems[queryItem['item_id']] = {};
        }
        for (const queryItemMetric in queryItem) {
          if (!['item_id', 'time', 'bucket'].includes(queryItemMetric)) {
            metricsItems[queryItem['item_id']][queryItemMetric] = queryItem[queryItemMetric];
          }
        }
      }

      return metricsItems;
    } else {
      return {};
    }
  }

  async getLastDailyValuesFromTable(): Promise<ILastMetricItem | {}> {
    if (!this.initialized) {
      await this.init();
    }
    if (this.exists) {
      let unionQuery: string = '';

      for (const hwType in this.structure) {
        for (const subsystem in this.structure[hwType]) {

          if (this.excluded[hwType] && this.excluded[hwType].includes(subsystem)) {
            continue;
          }

          if (!this.structure[hwType][subsystem].itemIds || !this.structure[hwType][subsystem].metrics) {
            continue;
          }

          let dbArray = this.genIdsArray(hwType, subsystem);
          let metrics = this.genMetricsQueryPart(hwType, subsystem, 'last');

          if (unionQuery.length === 0) {
            unionQuery +=
              '(SELECT item_id, ' +
              metrics +
              ' FROM ' +
              Metric.SCHEMA +
              'metrics_' +
              hwType +
              '_' +
              subsystem +
              "_1d WHERE item_id in " +
              dbArray +
              ' GROUP BY item_id) ';
          } else {
            unionQuery +=
              'UNION (SELECT item_id, ' +
              metrics +
              ' FROM ' +
              Metric.SCHEMA +
              'metrics_' +
              hwType +
              '_' +
              subsystem +
              "_1d WHERE item_id in " +
              dbArray +
              ' GROUP BY item_id) ';
          }
        }
      }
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
      return {};
    }
  }

  async getLastValuesFromTable(): Promise<ILastMetricItem | {}> {
    if (!this.initialized) {
      await this.init();
    }
    if (this.exists) {
      let unionQuery: string = '';

      for (const hwType in this.structure) {
        for (const subsystem in this.structure[hwType]) {

          // not needed, nonExistMetrics added below

          // if (this.excluded[hwType] && this.excluded[hwType].includes(subsystem)) {
          //   continue;
          // }

          if (!this.structure[hwType][subsystem].itemIds || !this.structure[hwType][subsystem].metrics) {
            continue;
          }

          let dbArray = '(VALUES ';
          for (const [i, value] of this.structure[hwType][subsystem].itemIds.entries()) {
            if (i === this.structure[hwType][subsystem].itemIds.length - 1) {
              dbArray += "('" + value + "'))";
            } else {
              dbArray += "('" + value + "'),";
            }
          }

          const metrics = this.genMetricsQueryPart(hwType, subsystem);

          if (unionQuery.length === 0) {
            unionQuery += `(SELECT * FROM (SELECT distinct on (item_id) item_id, bucket, ${metrics} FROM ${Metric.SCHEMA}metrics_${hwType}_${subsystem}_5m WHERE bucket > now () - INTERVAL '6 hours' ORDER BY item_id, bucket DESC) subselect WHERE subselect.item_id = ANY ${dbArray})`;
          } else {
            unionQuery += ` UNION (SELECT * FROM (SELECT distinct on (item_id) item_id, bucket, ${metrics} FROM ${Metric.SCHEMA}metrics_${hwType}_${subsystem}_5m WHERE bucket > now () - INTERVAL '6 hours' ORDER BY item_id, bucket DESC) subselect WHERE subselect.item_id = ANY ${dbArray})`;
          }
        }
      }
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
      return {};
    }
  }

  //  async getLastTimestampFromTable() {
  //    if (!this.initialized) {
  //      await this.init();
  //    }
  //    if (this.exists) {
  //      let unionQuery: string = '';
  //      let HwTypes: string[] = [];
  //      let subsystems: string[] = [];
  //      let totalIds: string[] = [];
  //
  //      for (const hwType in this.structure) {
  //        HwTypes.push(hwType);
  //        for (const subsystem in this.structure[hwType]) {
  //          subsystems.push(subsystem);
  //          if (!this.structure[hwType][subsystem].itemIds) {
  //            continue;
  //          }
  //          for (const [i, value] of this.structure[hwType][subsystem].itemIds.entries()) {
  //            totalIds.push(value);
  //          }
  //        }
  //      }
  //
  //      unionQuery =
  //        "SELECT item_id, updated_at as time FROM" +
  //        " last_timestamps" +
  //        " WHERE" +
  //        " hw_type IN ('','" + HwTypes.join("','") + "')" +
  //        " AND" +
  //        " subsystem IN ('','" + subsystems.join("','") + "')" +
  //        " AND" +
  //        " item_id IN ('','" + totalIds.join("','") + "')";
  //
  //      try {
  //        // table check
  //        const repository = getDataSource().getRepository('last_timestamps');
  //        if (!repository.metadata.columns) {
  //          return {};
  //        }
  //      } catch (e) {
  //        return {};
  //      }
  //
  //      const query = await this.entityManager.query(unionQuery);
  //
  //      let metricsItems = {};
  //      for (const queryItem of query) {
  //        if (!metricsItems[queryItem['item_id']]) {
  //          metricsItems[queryItem['item_id']] = queryItem['time'];
  //        }
  //      }
  //      return metricsItems;
  //    } else {
  //      return {};
  //    }
  //  }

  /**
  * Gets timestamp of the last datapoint for given item_ids
  * @param {'5m'| '1h' | '6h' | '1d'} chosenAggregate chooses which table to use othewise searches raw data
  * @param {number} sinceHours only looks at data newer than now() - sinceHours, so TimescaleDB can skip older chunks
  * @returns {"uuid": "2024-06-20T00:00:00.000Z"}
  */
  async getLastTimestampFromTable(chosenAggregate?: '5m' | '1h' | '6h' | '1d', sinceHours?: number) {
    let dateType: 'time' | 'bucket' = chosenAggregate ? 'bucket' : 'time';
    let tableType: string = chosenAggregate ? `_${chosenAggregate}` : '';
    const timeFilter = sinceHours ? ` AND ${dateType} > now() - interval '${Number(sinceHours)} hours'` : '';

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
            const repository = getDataSource().getRepository('metrics.metrics_' + hwType + '_' + subsystem);
            if (!repository.metadata.columns) {
              continue;
            }
          } catch (e) {
            continue;
          }

          let dbArray = this.genIdsArray(hwType, subsystem);

          if (unionQuery.length === 0) {
            unionQuery +=
              `(SELECT item_id, last(${dateType}, ${dateType}) as time FROM ` +
              Metric.SCHEMA +
              'metrics_' +
              hwType +
              '_' +
              subsystem + tableType +
              " WHERE item_id IN " +
              dbArray + timeFilter +
              " group by item_id) ";
          } else {
            unionQuery +=
              `UNION (SELECT item_id, last(${dateType}, ${dateType}) as time  FROM ` +
              Metric.SCHEMA +
              'metrics_' +
              hwType +
              '_' +
              subsystem + tableType +
              " WHERE item_id IN " +
              dbArray + timeFilter +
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
    } else {
      return {};
    }
  }

  /**
  * Gets timestamp of the last datapoint for the wrapper's item_ids: raw data of the last 6 hours,
  * items without recent data fall back to the 1h and then the 1d aggregate (bucket start, so less precise)
  * @returns {"uuid": "2024-06-20T00:00:00.000Z"}
  */
  async getLastTimestamps(): Promise<{ [item_id: string]: Date }> {
    let lastTimestamps = await this.getLastTimestampFromTable(undefined, 6);
    for (const aggregate of ['1h', '1d'] as const) {
      const missingIds = this.uuids.filter(id => !lastTimestamps[id]);
      if (missingIds.length === 0) {
        break;
      }
      lastTimestamps = { ...lastTimestamps, ...await (new MetricsWrapper([], missingIds)).getLastTimestampFromTable(aggregate) };
    }
    return lastTimestamps;
  }

  /**
   * Returns hw_types whose metric granularity is 5 minutes.
   * Derived from declarative `granularity` / `defaultGranularity` in class definitions
   * (see service/metrics/class/*.ts and common/constants/metricGranularity.constants.ts).
   *
   * Do NOT push hw_types here manually - declare them in their class/technology definition.
   */
  static getMin5MinutesIntervalFromDefinitions(): string[] {
    return getHwTypesByGranularity(MetricGranularity.FIVE_MINUTES);
  }

  static getMin5MinutesInterval(): string[] {
    const min5MinutesHwTypes = [...new Set(
      findInSchema({ minInterval: 5 })
        .map(def => def.hw_type)
        .filter((hwType): hwType is string => !!hwType)
    )];

    if (min5MinutesHwTypes.length > 0) {
      return min5MinutesHwTypes;
    }

    return this.getMin5MinutesIntervalFromDefinitions();
  }

  /** The aggregate table of a hw type/subsystem for `interval`, see PerformanceBuilder.getTableByInterval. */
  private static tableFor(hwType: string, subsystem: string, interval: number, min5minutesInterval?: string[]): string {
    return PerformanceBuilder.getTableByInterval(`${Metric.SCHEMA}metrics_${hwType}_${subsystem}`, hwType, interval, min5minutesInterval);
  }

  // methods handling class definition and technology

  /**
   * Returns metrics, searches in all classes
   * @param {string | string[]} hwType hw_type
   * @param {string} subsystem subsystem
   * @param {boolean} exclude skip excluded
   * @returns {Promise<_Class.IMetric[]>}
   */
  static async getMetrics(hwType: string | string[], subsystem: string, exclude: 'alerting' | 'customGroup' | 'exporter' | 'reporter' | 'dashboard_graph' = undefined): Promise<_Class.IMetric[]> {

    if (Array.isArray(hwType)) {
      // metrics across hw_types

      let metrics: IMetric[] = [];

      for (const hwT of hwType) {
        const hMetrics = await MetricsWrapper.getMetrics(hwT, subsystem, exclude);
        if (hMetrics === undefined) {
          continue;
        }

        if (metrics.length === 0) {
          metrics = hMetrics;
          continue;
        } else {
          for (const hMetric of hMetrics) {
            if (metrics.find(metric => metric.metric === hMetric.metric) === undefined) {
              metrics.push(hMetric);
            }
          }
        }

        // let merged: IMetric[] = [];
        // if (metrics.length === 0) {
        //   merged = hMetrics;
        // } else {
        //   for (let i = 0; i < metrics.length; i++) {
        //     merged.push({
        //       ...metrics[i],
        //       ...hMetrics.find((itmInner) => itmInner.metric === metrics[i].metric),
        //     });
        //   }
        // }
        // metrics = merged;
      }

      return metrics;

    } else {
      // metrics per one hw_type
      return (await this.getMetricSources(hwType, subsystem, exclude)).map(source => source.definition);
    }
  }

  // like getMetrics, but keeps the pre-default definition too, so callers can tell a stated value from a default
  static async getMetricSources(hwType: string, subsystem: string, exclude: MetricExclude = undefined): Promise<MetricSource[]> {
    const classes = await Architecture.getClasses();
    for (const _class of classes) {
      if (this.getHwTypeDefinition(_class.class as ClassKey, hwType)) {
        return this.metricSourcesOf(_class.class as ClassKey, hwType, subsystem, exclude);
      }
    }
    return [];
  }

  static metricSourcesOf(classKey: ClassKey, hwType: string, subsystem: string, exclude: MetricExclude = undefined): MetricSource[] {
    const hwTypeDefinition = this.getHwTypeDefinition(classKey, hwType);
    if (hwTypeDefinition === undefined || classKey === undefined) {
      return [];
    }
    const subsystemDefinition = hwTypeDefinition['subsystems'] ? hwTypeDefinition['subsystems'][subsystem] : undefined;
    if (!subsystemDefinition) {
      console.warn("[getMetrics] error: " + hwType + " " + subsystem + " not found");
      return [];
    }

    const sources: MetricSource[] = [];

    if (subsystemDefinition['metrics']) {
      // default definition of metrics
      const metrics = subsystemDefinition['metrics'];
      let top = subsystemDefinition['top']
        ? subsystemDefinition['top']
        : {};

      // skip excluded metric
      for (const index in metrics) {
        if (exclude && subsystemDefinition['excluded'] && ((subsystemDefinition['excluded'][exclude] && subsystemDefinition['excluded'][exclude].includes(metrics[index]['metric'])) || (subsystemDefinition['excluded']['all'] && subsystemDefinition['excluded']['all'].includes(metrics[index]['metric'])))) {
          continue;
        }
        if (metrics[index]) {
          sources.push({
            definition: {
              ...metrics[index],
              wrappedLabel: 'wrappedLabel' in metrics[index]
                ? metrics[index]['wrappedLabel']
                : undefined,
              longLabel: 'longLabel' in metrics[index]
                ? metrics[index]['longLabel']
                : metrics[index]['label'],
              top: this.findTopMetric(top, metrics[index]['metric']),
              defaultPrefix: metrics[index]['defaultPrefix'] !== undefined
                ? metrics[index]['defaultPrefix']
                : null,
              defaultPrecision: metrics[index]['defaultPrecision'] !== undefined
                ? metrics[index]['defaultPrecision']
                : 0,
              metricType: metrics[index]['metricType'] ?? undefined,
              customGroupLabel: metrics[index]['customGroupLabel'] ?? undefined,
            },
            declared: metrics[index],
            origin: 'metrics',
          });
        }
      }
    }

    // storages & san have metrics embedded in the page definition
    if ([ClassKey.STORAGE, ClassKey.SAN, ClassKey.LAN].includes(ClassKey[classKey.toUpperCase()])) {
      const fromPages = this.pageMetricSourcesOf(classKey, hwType, subsystem);

      // merge
      if (fromPages && fromPages.length >= 1) {
        fromPages.forEach(source => {
          const metric = source.definition;
          if (exclude && subsystemDefinition['excluded'] && ((subsystemDefinition['excluded'][exclude] && subsystemDefinition['excluded'][exclude].includes(metric.metric)) || (subsystemDefinition['excluded']['all'] && subsystemDefinition['excluded']['all'].includes(metric.metric)))) {
            return;
          }
          else if (sources.find(m => m.definition.metric === metric.metric) === undefined) {
            sources.push(source);
          }
        });
      }
    }

    return sources;
  }

  static hasMetrics(classKey: ClassKey, hwType: string, subsystem: string): boolean {
    let hwTypeDefinition: _Class.ITechnologyHwType<_Class.IDefaultSubsystem> = this.getHwTypeDefinition(classKey, hwType);
    if (hwTypeDefinition !== undefined) {
      const subsystemDefinition = hwTypeDefinition['subsystems'] ? hwTypeDefinition['subsystems'][subsystem] : undefined;
      return subsystemDefinition !== undefined && (subsystemDefinition['metrics'] !== undefined || subsystemDefinition['single'] !== undefined);
    } else {
      console.warn("[hasMetrics] error: " + hwType + " " + subsystem + " not found");
      return false;
    }
  }

  /**
   * Returns heatmap labels
   * @param {ClassLabel} _class hw_type
   * @param {string} hwType hw_type
   * @param {string} subsystem subsystem
   * @returns {{[key: string]: string}}
   */
  static getHeatmapLabels(_class: ClassKey, hwType: string, subsystem: string): { [key: string]: string; } {
    const subsystemDefinition = this.getSubsystemDefinition(_class, hwType, subsystem);
    if (subsystemDefinition) {
      if (subsystemDefinition['heatmap']) {
        const heatmap: { [key: string]: string; } = {};
        for (const heatmapItem of subsystemDefinition['heatmap']) {
          heatmap[heatmapItem['key']] = heatmapItem['label'];
        }
        return heatmap;
      } else {
        return {};
      }
    } else {
      console.warn("[getHeatmapLabels] " + _class + " " + hwType + " " + subsystem + " not found");
      return {};
    }
  }

  /**
   * Returns template
   * @param {ClassLabel} _class hw_type
   * @param {string} hwType hw_type
   * @param {string} subsystem subsystem
   * @returns {_Class.DashboardTemplate | null}
   */
  static getTemplate(_class: ClassKey, hwType: string, subsystem: string): _Class.DashboardTemplate | null {
    const subsystemDefinition = this.getSubsystemDefinition(_class, hwType, subsystem);
    if (subsystemDefinition) {
      if (subsystemDefinition['template']) {
        return subsystemDefinition['template'];
      } else {
        return null;
      }
    } else {
      console.warn("[getTemplate] " + _class + " " + hwType + " " + subsystem + " not found");
      return null;
    }
  }

  /**
   * Returns metrics definitions, searches in individual page definitions
   * @see Storage for definitions detail
   * @param {ClassLabel} _class hw_type
   * @param {string} hwType hw_type
   * @param {string} subsystem subsystem
   * @returns {IMetric[]}
   */
  static getMetricsFromPages(_class: ClassKey, hwType: string, subsystem: string): IMetric[] {
    return this.pageMetricSourcesOf(_class, hwType, subsystem).map(source => source.definition);
  }

  static pageMetricSourcesOf(_class: ClassKey, hwType: string, subsystem: string): MetricSource[] {
    let sources: MetricSource[] = [];

    const subsystemDefinition = this.getSubsystemDefinition(_class, hwType, subsystem);

    const handleTab = (tab: {
      label: string;
      metrics: _Class.IFullMetric[];
    }) => {
      // for each metric definition
      for (const metricIndex in tab['metrics']) {
        const definition = tab['metrics'][metricIndex];

        if (definition['metric']) {
          const metric = definition['metric'];
          sources.push({
            definition: {
              ...definition,
              metric: metric,
              label: definition['label'],
              wrappedLabel: definition['wrappedLabel']
                ? definition['wrappedLabel']
                : undefined,
              longLabel: definition['longLabel']
                ? definition['longLabel']
                : definition['label'],
              unit: definition['unit'],
              shortcut: definition['shortcut'],
              defaultPrefix: definition['defaultPrefix']
                ? definition['defaultPrefix']
                : undefined,
              defaultPrecision: definition['defaultPrecision'] !== undefined
                ? definition['defaultPrecision']
                : 0,
              top: subsystemDefinition['top'] && this.findTopMetric(subsystemDefinition['top'], metric),
              metricType: definition['metricType']
                ? definition['metricType']
                : undefined,
              customGroupLabel: definition['customGroupLabel'] ?? undefined,
            },
            declared: definition,
            origin: 'page',
          });
        }
      }
    };

    if (subsystemDefinition && subsystemDefinition['single']) {
      // for each tab in single page
      for (const tab in subsystemDefinition['single']) {
        const tabDefinition = subsystemDefinition['single'][tab];

        if (!tabDefinition) {
          console.warn("[getMetricsFromPages] error: " + _class + " " + hwType + " " + subsystem + " single tab " + tab + " not found");
          continue;
        }

        // tab defined
        if (tabDefinition['metrics']) {
          handleTab(tabDefinition);
        }

        // subtab defined
        if (tabDefinition['subTabs']) {
          for (const subTab in tabDefinition['subTabs']) {
            const subTabDefinition = tabDefinition['subTabs'][subTab];
            if (subTabDefinition['metrics']) {
              handleTab(subTabDefinition);
            }
          }
        }
      }
    }
    return sources;
  }

  /**
   * Returns the class-level definition of a metric (e.g. `San.metrics`), independent of hw type and subsystem.
   * Storage, SAN and LAN define the shared metrics there. Used as a fallback when the hw type/subsystem
   * doesn't register the metric itself (e.g. totals pages aggregating several hw types).
   * @returns {Partial<IMetric>} or undefined if the class has no such metric
   */
  static getClassMetric(_class: ClassKey, metric: string): Partial<IMetric> | undefined {
    const definition = this.getFullClassDefinition(_class)?.['metrics']?.[metric];
    if (!definition) {
      return undefined;
    }
    return {
      ...definition,
      defaultPrefix: definition['defaultPrefix'] !== undefined ? definition['defaultPrefix'] : null,
      defaultPrecision: definition['defaultPrecision'] !== undefined ? definition['defaultPrecision'] : 0
    };
  }

  /**
   * Returns metric definition
   * @param {ClassLabel} _class hw_type
   * @param {string} hwType hw_type
   * @param {string} subsystem subsystem
   * @param {string} metric metric
   * @returns {Partial<IMetric>} or empty object if not found
   */
  static getMetric(_class: ClassKey, hwType: string, subsystem: string, metric: string): Partial<IMetric> {
    const subsystemDefinition = this.getSubsystemDefinition(_class, hwType, subsystem);
    if (subsystemDefinition) {
      // storages & san have metrics embedded in the page definition
      if ([ClassKey.STORAGE, ClassKey.SAN, ClassKey.LAN].includes(_class)) {
        if (subsystemDefinition['metrics'] && subsystemDefinition['metrics'][metric]) {
          // direct metrics
          return {
            ...subsystemDefinition['metrics'][metric],
            defaultPrefix: subsystemDefinition['metrics'][metric]['defaultPrefix'] !== undefined
              ? subsystemDefinition['metrics'][metric]['defaultPrefix']
              : null,
            defaultPrecision: subsystemDefinition['metrics'][metric]['defaultPrecision'] !== undefined
              ? subsystemDefinition['metrics'][metric]['defaultPrecision']
              : 0
          };
        } else {
          // metric from tab def
          const metrics = this.getMetricsFromPages(_class, hwType, subsystem);
          const metricFromPages = metrics.find(metricDef => metricDef.metric === metric);
          return metricFromPages ? metricFromPages : {};
        }
      } else {
        // default definition of metrics
        if (!subsystemDefinition['metrics']) {
          console.warn("[getMetric] not metrics found in " + _class + " " + hwType + " " + subsystem + " " + metric);
        }
        // optional chaining: a subsystem with no metrics at all should return {}, not throw
        return subsystemDefinition['metrics']?.[metric]
          ? {
            ...subsystemDefinition['metrics'][metric],
            defaultPrefix: subsystemDefinition['metrics'][metric]['defaultPrefix'] !== undefined
              ? subsystemDefinition['metrics'][metric]['defaultPrefix']
              : null,
            defaultPrecision: subsystemDefinition['metrics'][metric]['defaultPrecision'] !== undefined
              ? subsystemDefinition['metrics'][metric]['defaultPrecision']
              : 0
          }
          : {};
      }
    } else {
      console.error("[getMetric] error: " + _class + " " + hwType + " " + subsystem + " " + metric);
      return {};
    }
  }

  /**
   * Returns class key, searches in all classes
   *
   * @param {string} hwType hw_type
   * @returns {Promise<ClassKey> | undefined} (undefined if not found)
   */
  static async findClassKey(hwType: string): Promise<ClassKey> {
    let hwTypeDefinition: _Class.ITechnologyHwType<_Class.IDefaultSubsystem>;
    const classes = await Architecture.getClasses();
    let classKey: ClassKey;
    for (const _class of classes) {
      hwTypeDefinition = this.getHwTypeDefinition(_class.class as ClassKey, hwType);
      if (hwTypeDefinition) {
        classKey = _class.class as ClassKey;
        return classKey;
      }
    }
    console.warn(`[findClassKey] error: hwType '${hwType}' not found`);

    return undefined;
  }

  /**
   * Returns metric definition, searches in all classes
   *
   * @param {string} hwType hw_type
   * @param {string} subsystem subsystem
   * @param {string} metric metric
   * @returns {Promise<Partial<IMetric>> | Promise<{}>} (empty object if not found)
   */
  static async getMetricFindClass(hwType: string, subsystem: string, metric: string): Promise<Partial<IMetric>> {
    if (hwType && subsystem) {
      const classKey = await MetricsWrapper.findClassKey(hwType);
      const metricDefinition = classKey ? MetricsWrapper.getMetric(classKey, hwType, subsystem, metric) : {};
      if ((typeof metricDefinition === "object") && Object.keys(metricDefinition).length) {

        return metricDefinition;
      }
    }
    console.warn("[getMetricFindClass] error: " + hwType + " " + subsystem + " not found");

    return {};
  }

  static async getAgentMetric(metric: string): Promise<Partial<IMetric>> {
    const metricDefinition = MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, 'server', metric);
    if ((typeof metricDefinition === "object") && Object.keys(metricDefinition).length) {
      metricDefinition.label = "OS Agent " + metricDefinition?.label?.replace("%", "");
      return metricDefinition;
    }

    console.warn("[getAgentMetric] error: " + HwTypeKey.LINUX + " server " + metric + " not found");
    return {};
  }

  /**
   * Returns the class definition
   * @see Virtualization for definitions detail
   * @param {ClassLabel} _class class
   * @returns {ITechnology<_Class.IDefaultSubsystem>} or undefined if not found
   */
  static getClassDefinition(_class: ClassKey): ITechnology<_Class.IDefaultSubsystem> {
    const className = _class.charAt(0).toUpperCase() + _class.slice(1);
    try {
      const Class = (<any>_Class)[className];
      return Class['technology'] as ITechnology<_Class.IDefaultSubsystem>;
    } catch (e) {
      console.error("[getClassDefinition] error: " + className + " not found");
      return undefined;
    }
  }

  /**
   * Returns the full class definition
   * @see Virtualization for definitions detail
   * @param {ClassLabel} _class class
   * @returns {_Class.IClassDefinition} or undefined if not found
   */
  static getFullClassDefinition(_class: ClassKey): _Class.IClassDefinition {
    const className = _class.charAt(0).toUpperCase() + _class.slice(1);
    try {
      const Class = (<any>_Class)[className];
      return Class as _Class.IClassDefinition;
    } catch (e) {
      console.error("[getClassDefinition] error: " + className + " not found");
      return undefined;
    }
  }

  /**
   * Returns the CMDB configuration for a class
   * @param _class class
   * @returns CMDB configuration or undefined if not found
   */
  static getClassCmdbConfiguration(_class: ClassKey): _Class.IClassCMDBConfiguration {
    const className = _class.charAt(0).toUpperCase() + _class.slice(1);
    try {
      const Class = (<any>_Class)[className];
      return Class['cmdbConfiguration'] as _Class.IClassCMDBConfiguration;
    } catch (e) {
      console.error("[getClassCmdbConfiguration] error: " + className + " not found");
      return undefined;
    }
  }

  /**
   * Returns the hw_type definition
   * @see Virtualization for definitions detail
   * @param {ClassLabel} _class class
   * @param {string} hwType hw_type
   * @returns {_Class.ITechnologyHwType<_Class.IDefaultSubsystem>} or undefined if not found
   */
  static getHwTypeDefinition(_class: ClassKey, hwType: string): _Class.ITechnologyHwType<_Class.IDefaultSubsystem> {
    const classDefinition = this.getClassDefinition(_class);
    if (classDefinition && classDefinition[hwType]) {
      return classDefinition[hwType];
    } else {
      return undefined;
    }
  }

  static getHwTypeCmdbConfiguration(_class: ClassKey, hwType: string): _Class.IHwTypeCMDBConfiguration {
    const classCmdbConfiguration = this.getClassDefinition(_class);
    if (classCmdbConfiguration && classCmdbConfiguration[hwType]) {
      return classCmdbConfiguration[hwType].cmdbConf;
    } else {
      return undefined;
    }
  }

  /**
   * Returns the subsystem definition
   * @see Virtualization for definitions detail
   * @param {ClassLabel} _class class
   * @param {string} hwType hw_type
   * @param {string} subsystem subsystem
   * @returns {_Class.IDefaultSubsystem} or undefined if not found
   */
  static getSubsystemDefinition(_class: ClassKey, hwType: string, subsystem: string, isTop = false): _Class.IDefaultSubsystem {
    const hwTypeDefinition = this.getHwTypeDefinition(_class, hwType);
    if (!hwTypeDefinition || !hwTypeDefinition['subsystems'] || !hwTypeDefinition['subsystems'][subsystem]) {
      return undefined;
    } else {
      if (hwTypeDefinition['subsystems'] && hwTypeDefinition['subsystems'][subsystem]?.isMappable && isTop) {
        // add linux metrics
        let linuxDefinition = this.getHwTypeDefinition(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX);
        if (linuxDefinition) {
          const linuxMetrics = linuxDefinition['subsystems']['server'].metrics;
          if (!linuxMetrics) {
            return hwTypeDefinition['subsystems'][subsystem];
          }
          return {
            ...hwTypeDefinition['subsystems'][subsystem],
            metrics: {
              ...(linuxMetrics || {}),
              ...(hwTypeDefinition['subsystems'][subsystem].metrics || {})
            }
          };

          // hwTypeDefinition['subsystems'][subsystem].metrics = {
          //   ...(linuxMetrics || {}),
          //   ...(hwTypeDefinition['subsystems'][subsystem].metrics || {})
          // };
        }

      }
      return hwTypeDefinition['subsystems'][subsystem];
    }
  }

  /**
   * Returns the tab label for url
   * @see Virtualization for definitions detail
   * @param {ClassLabel} _class class
   * @param {string} hwType hw_type
   * @param {string} subsystem subsystem
   * @param {string} metric metric
   * @returns {string} or undefined if not found
   */
  static findTabLabelByMetric(_class: ClassKey, hwType: string, subsystem: string, metric: string): string {
    const subsystemDefinition = this.getSubsystemDefinition(_class, hwType, subsystem);
    if (!subsystemDefinition) {
      return undefined;
    }

    if ([ClassKey.STORAGE, ClassKey.SAN, ClassKey.LAN].includes(_class)) {
      const storageSubsystem: _Class.IStorageSubsystem = subsystemDefinition as _Class.IStorageSubsystem;
      if (!storageSubsystem.single) {
        return undefined;
      }

      for (const tabKey in storageSubsystem.single) {
        const tab = storageSubsystem.single[tabKey];
        if (!tab) {
          continue;
        }

        const hasMetric = tab.metrics?.find(tabMetric => tabMetric.metric == metric);
        if (hasMetric) {
          return tab.label;
        }
      }
    } else {
      // virtualizations do not have tab definitions
      return undefined;
    }

    return undefined;
  }

  /**
   * Search for the parent definition for the given subsystem
   * @param {ClassLabel} _class item class
   * @param {string} hwType item hw_type
   * @param {string} subsystem item subsystem
   * @returns {ParentType} or undefined if not found
   */
  static getParent(_class: ClassKey, hwType: string, subsystem: string): ParentType {
    const subsystemDefinition = this.getSubsystemDefinition(_class, hwType, subsystem);
    if (subsystemDefinition) {
      if (subsystemDefinition['parent']) {
        const parent = subsystemDefinition['parent'];
        const parentSubsystemDefinition = this.getSubsystemDefinition(_class, hwType, parent);
        if (parentSubsystemDefinition) {
          return {
            label: parentSubsystemDefinition['label'] ? parentSubsystemDefinition['label'] : parent,
            //label: parent,
            subsystem: parent,
            hasPage: parentSubsystemDefinition['metrics'] !== undefined || parentSubsystemDefinition['single'] !== undefined
          };
        } else {
          return {
            label: parent,
            subsystem: parent,
            hasPage: false
          };
        }
      }
    } else {
      console.warn("[getParent] error: " + _class + " " + hwType + " " + subsystem);
      return undefined;
    }
  }

  /**
   * Returns information about the parent and whether it has a separate page
   * @param {ClassLabel} _class parent class
   * @param {string} hwType parent hw_type
   * @param {string} parent parent subsystem
   * @returns {ParentType}
   */
  static getParentInfo(_class: ClassKey, hwType: string, parent: string): ParentType {
    if (!_class || !hwType || !parent) {
      return null;
    }

    const subsystemDefinition = this.getSubsystemDefinition(_class, hwType, parent);
    if (subsystemDefinition) {
      return {
        //label: parentDef['label'] ? parentDef['label'] : parent,
        label: parent,
        subsystem: parent,
        hasPage: subsystemDefinition['metrics'] !== undefined || subsystemDefinition['single'] !== undefined
      };
    } else {
      return {
        label: parent.charAt(0).toUpperCase() + parent.slice(1),
        subsystem: parent,
        hasPage: false
      };
    }
  }

  /**
   * Returns information about configurations
   * @param {ClassLabel} _class parent class
   * @param {string} hwType hw_type
   * @param {string} subsystem subsystem
   * @returns {IConfiguration}
   */
  static getConfiguration(_class: ClassKey, hwType: string, subsystem: string, exclude?: string): IConfiguration {
    const subsystemDefinition = this.getSubsystemDefinition(_class, hwType, subsystem);
    if (subsystemDefinition && subsystemDefinition['configuration']) {
      let keys = Object.keys(subsystemDefinition['configuration'])
        .filter(key => !subsystemDefinition['excluded']?.[exclude]?.includes(key));
      //if (_class === ClassKey.STORAGE) {
      //  keys = keys.filter(key => !subsystemDefinition['excluded']?.['global_table']?.includes(key));
      //}
      return keys.reduce((obj, key) => {
        obj[key] = subsystemDefinition['configuration'][key];

        // convert metric defaultPrecision to configuration decimal
        if (obj[key]?.['defaultPrecision'] !== undefined) {
          obj[key]['decimal'] = obj[key]['defaultPrecision'];
          obj[key]['defaultPrecision'] = undefined;
        }

        return obj;
      }, {});
    } else {
      return {};
    }
  }

  /**
   * Returns all configurations for device and all subsystems for a given hwType
   * @param {ClassKey} _class
   * @param {string} hwType
   * @param {string} [exclude] Optional exclusion key
   * @returns {ISubsystemConfiguration[]} Aggregated configuration object
   */
  static getAllSubsystemConfigurations(_class: ClassKey, hwType: string, exclude?: string): ISubsystemConfiguration[] {
    const hwTypeDefinition = this.getHwTypeDefinition(_class, hwType);
    if (!hwTypeDefinition) return [];

    let results: ISubsystemConfiguration[] = [];
    // Add all subsystem-level configurations
    if (hwTypeDefinition['subsystems']) {
      for (const subsystemKey of Object.keys(hwTypeDefinition['subsystems'])) {
        if (subsystemKey === 'device') {
          continue;
        }
        const label = hwTypeDefinition['subsystems'][subsystemKey]['label'] || subsystemKey;
        const parent = hwTypeDefinition['subsystems'][subsystemKey]['parent'] || null;
        const subsystem = hwTypeDefinition['subsystems'][subsystemKey];
        let subsystemConfig: IConfiguration = {};
        if (subsystem['configuration']) {
          // Add configuration entries, filtering by exclusion
          Object.keys(subsystem['configuration'])
            .filter(key => !subsystem['excluded']?.[exclude]?.includes(key))
            .forEach(key => {
              subsystemConfig[key] = subsystem['configuration'][key];
            });
        }
        if (subsystemConfig && Object.keys(subsystemConfig).length > 0) {
          results.push({ label: label, parent: parent, key: subsystemKey, config: subsystemConfig });
        }
      }
    }

    return results;
  }

  /**
   * Returns topologies
   * @param {ClassLabel} _class parent class
   * @param {string} hwType hw_type
   * @param {string} subsystem subsystem
   * @returns {_Class.ITopology}
   */
  static getTopologies(_class: ClassKey, hwType?: string, subsystem?: string): _Class.ITopology {
    const result: _Class.ITopology = {};

    const handleRootLevelTopologies = (definition: _Class.IClassDefinition | _Class.ITechnologyHwType<_Class.IDefaultSubsystem>) => {
      if (definition?.['topology']?.['topologies']) {
        const rootTopologies = definition['topology']['topologies'];

        for (const [type, value] of Object.entries(rootTopologies)) {
          // If it's an object with subsystems, check if it contains this subsystem
          if (typeof value === 'object' && value['subsystems']) {
            if (value['subsystems'].includes(subsystem)) {
              // A topology can opt out of specific hw_types (e.g. SAN-switch topology is
              // meaningless for Ethernet/iSCSI-only NAS like TrueNAS — ports have no FC WWN).
              if (Array.isArray(value['excludeHwType']) && hwType && value['excludeHwType'].includes(hwType)) continue;
              if (Array.isArray(value['includeHwType']) && hwType && !value['includeHwType'].includes(hwType)) continue;
              result[type] = value;
            }
          }
        }
      }
    };

    if (subsystem) {
      // 1. Load topologies defined at subsystem level (current behavior)
      const subsystemDefinition = this.getSubsystemDefinition(_class, hwType, subsystem);
      if (subsystemDefinition?.['topologies']) {
        Object.assign(result, subsystemDefinition['topologies']);
      }

      // 2. Load topologies from hw_type level that have this subsystem in subsystems[]
      handleRootLevelTopologies(
        this.getHwTypeDefinition(_class, hwType)
      );

      // 3. Load topologies from class level that have this hw_type and subsystem in subsystems[]
      handleRootLevelTopologies(
        this.getFullClassDefinition(_class)
      );
    } else if (hwType) {
      // Root level for specific hwType
      const hwTypeDefinition = this.getHwTypeDefinition(_class, hwType);
      if (hwTypeDefinition?.['topology']?.['topologies']) {
        Object.assign(result, hwTypeDefinition['topology']['topologies']);
      }
    } else {
      // Pure class level (no hwType, no subsystem)
      const classDefinition = this.getFullClassDefinition(_class);
      if (classDefinition?.['topology']?.['topologies']) {
        Object.assign(result, classDefinition['topology']['topologies']);
      }
    }

    return result;
  }

  /**
   * Returns Event tables
   * @param {ClassLabel} _class parent class
   * @param {string} hwType hw_type
   * @param {string} subsystem subsystem
   * @returns {_Class.EventTable[]}
   */
  static getEventTables(_class: ClassKey, hwType?: string, subsystem?: string): _Class.EventTable[] {
    const subsystemDefinition = this.getSubsystemDefinition(_class, hwType, subsystem);
    if (subsystemDefinition && subsystemDefinition['eventTables']) {
      return subsystemDefinition['eventTables'];
    } else {
      return null;
    }
  }

  /**
 * Returns information about configurations
 * @param {ClassLabel} _class parent class
 * @param {string} hwType hw_type
 * @param {string} subsystem subsystem
 * @returns {IConfiguration}
 */

  static getCustomTableDefinitions(_class: ClassKey, hwType: string, subsystem: string): ICustomConfigurationTable {
    if (_class !== ClassKey.STORAGE) {
      const subsystemDefinition = this.getSubsystemDefinition(_class, hwType, subsystem);
      if (subsystemDefinition && subsystemDefinition['customTables']) {
        return subsystemDefinition['customTables'];
      } else {
        return {};
      }
    } else {
      const classDefinition = this.getClassDefinition(_class);
      if (classDefinition[hwType]?.subsystems[subsystem]?.['customTables']) {
        return classDefinition[hwType].subsystems[subsystem]['customTables'];
      }
    }
    return {};
  }

  static async getCustomTableData(_class: ClassKey, hwType: string, subsystem: string, item_ids: string[], dataDefinition: CustomTableDataElement): Promise<[CustomTable, string[]]> {
    const customTableDefinitions = this.getCustomTableDefinitions(_class, hwType, subsystem);
    const tableDefinitions = customTableDefinitions[dataDefinition.tablename].properties.map(property => {
      if (dataDefinition?.properties_key?.includes(Object.keys(property)[0])) {
        return Object.keys(property)[0];
      }
    });

    if (!tableDefinitions) {
      return [null, null];
    }
    const jsonBody = await getDataSource().getRepository(CustomTable).findOneBy({ item_id: In(item_ids), table_name: dataDefinition.tablename });
    if (!jsonBody || !('table_contents' in jsonBody)) {
      return [null, null];
    }

    return [jsonBody, tableDefinitions];
  }

  static async getCustomTablesData(_class: ClassKey, hwType: string, subsystem: string, item_ids: string[], dataDefinition: CustomTableDataElement): Promise<[CustomTable[], string[]]> {
    const customTableDefinitions = this.getCustomTableDefinitions(_class, hwType, subsystem);
    const tableDefinitions = customTableDefinitions[dataDefinition.tablename]?.properties.map(property => {
      if (dataDefinition?.properties_key?.includes(Object.keys(property)[0])) {
        return Object.keys(property)[0];
      }
    });

    if (!tableDefinitions) {
      return [[], null];
    }
    const jsonBodies = await getDataSource().getRepository(CustomTable).findBy({ item_id: In(item_ids), table_name: dataDefinition.tablename });

    return [jsonBodies.filter(jsonBody => 'table_contents' in jsonBody), tableDefinitions];
  }


  /**
   * Returns information about configurations
   * @param {ClassLabel} _class parent class
   * @param {string[]} hwTypes array of hw_type
   * @param {string} subsystem subsystem
   * @returns {IConfiguration}
   */
  static getConfigurations(_class: ClassKey, hwTypes: string[], subsystem: string): IConfiguration {
    let configurations: IConfiguration = {};

    for (const hwType of hwTypes) {
      const subsystemDefinition = this.getSubsystemDefinition(_class, hwType, subsystem);
      if (subsystemDefinition && subsystemDefinition['configuration']) {
        Object.assign(configurations, subsystemDefinition['configuration']);
      }
    }
    return configurations;
  }

  /**
   * Returns information about configurations
   * @param {ClassLabel} _class parent class
   * @param {string} hwType hw_type
   * @param {string} subsystem subsystem
   * @returns {_Class.IOverviewDefinition}
   */
  static getOverviewDefinition(_class: ClassKey, hwType: string, subsystem: string, variant?: string): Omit<_Class.IOverviewDefinition, 'variants'> {
    const subsystemDefinition = this.getSubsystemDefinition(_class, hwType, subsystem);
    if (subsystemDefinition && subsystemDefinition['overview']) {
      if (variant && subsystemDefinition['overview'].variants?.[variant]) {
        return subsystemDefinition['overview'].variants[variant];
      }
      return subsystemDefinition['overview'];
    } else {
      return null;
    }
  }

  /**
   * Returns information about configurations, searches in all classes
   * @param {string} hwType hw_type
   * @param {string} subsystem subsystem
   * @returns {IConfiguration}
   */
  static async getConfigurationFindClass(hwType: string, subsystem: string, exclude?: string): Promise<IConfiguration> {
    let hwTypeDefinition: _Class.ITechnologyHwType<_Class.IDefaultSubsystem>;
    const classes = await Architecture.getClasses();
    let classKey: ClassKey;
    for (const _class of classes) {
      hwTypeDefinition = this.getHwTypeDefinition(_class.class as ClassKey, hwType);
      if (hwTypeDefinition) {
        classKey = _class.class as ClassKey;
        return this.getConfiguration(classKey, hwType, subsystem, exclude);
      }
    }
    console.warn("[getMetricFindClass] error: " + hwType + " " + subsystem + " not found");
    return {};
  }

  static async getTopMetrics(hwType: string, subsystem: string): Promise<string[]> {
    let hwTypeDefinition: _Class.ITechnologyHwType<_Class.IDefaultSubsystem>;
    const classes = await Architecture.getClasses();
    let classKey: ClassKey;
    for (const _class of classes) {
      hwTypeDefinition = this.getHwTypeDefinition(_class.class as ClassKey, hwType);
      if (hwTypeDefinition) {
        classKey = _class.class as ClassKey;
        const subsystemDefinition = this.getSubsystemDefinition(classKey, hwType, subsystem);
        let topMetrics: string[] = [];
        if (subsystemDefinition.top) {
          for (const group in subsystemDefinition.top) {
            topMetrics.push(...subsystemDefinition.top[group]);
          }
        }
        return topMetrics;
      }
    }
    return [];
  }

  static async getClassConfigurations(_class: ClassKey): Promise<IConfiguration> {
    const className = _class.charAt(0).toUpperCase() + _class.slice(1);
    const classDefinition = (<any>_Class)?.[className];
    if (classDefinition) {
      return classDefinition['configurations'] ? classDefinition['configurations'] : {};
    }
    return {};
  }

  static getMetricsFromEntity(hwType: string, subsystem: string): string[] {
    try {
      const metricsRepository = getDataSource().getRepository(`metrics.metrics_${hwType}_${subsystem}`);
      const columns: string[] = metricsRepository.metadata.columns.map((column) => {
        return column.propertyName;
      });
      return columns;
    } catch (e) {
      return [];
    }
  }

  static skipOthers(_class: string, hwType: string, subsystem: string, metric: string): boolean {
    let metricDefinition: Partial<IMetric>;
    if (_class === 'storage') {
      metricDefinition = Storage.metrics[metric];
    } else if (_class === 'san') {
      metricDefinition = San.metrics[metric];
    } else if (_class === 'lan') {
      metricDefinition = Lan.metrics[metric];
    } else {
      metricDefinition = MetricsWrapper.getMetric(_class as ClassKey, hwType, subsystem, metric);
    }
    if (metricDefinition && metricDefinition.unit && [UNIT.percent as string, UNIT.millisecond as string].includes(metricDefinition.unit)) {
      return true;
    }
    return false;
  }

  static handleLongLabel(metrics: IMetric[]): IMetric[] {
    metrics.forEach(metric => {
      metric.label = metric.longLabel
        ? metric.longLabel
        : metric.label;
    });
    return metrics;
  }

  static findTopMetric(top: { [group: string]: string[]; }, metric: string): boolean {
    for (const group in top) {
      if (top[group].includes(metric)) {
        return true;
      }
    }
    return false;
  }

  static isStacked(metric: Partial<IMetric>): boolean {
    if (
      metric.unit === UNIT.percent ||
      metric.unit === UNIT.millisecond ||
      metric.unit === UNIT.temperature ||
      metric.unit === UNIT.voltage ||
      metric.unit === UNIT.bb_credits ||
      metric.unit === UNIT.crc_errors ||
      metric.unit === UNIT.link_fail ||
      metric.unit === UNIT.loss_sync ||
      metric.unit === UNIT.pcs_errors ||
      metric.unit === UNIT.enc_out ||
      metric.unit === UNIT.disc_c3 ||
      metric.metricType === MetricTypeKey.BLOCK_SIZE ||
      metric.unit === UNIT.sessions ||
      metric.metric.includes('sfp_power') ||
      ["load_avrg"].includes(metric.metric)
    ) {
      return false;
    }
    return true;
  }
}

