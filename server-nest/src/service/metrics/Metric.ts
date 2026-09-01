import bucketConfig from '@xormon/config/bucket.config';
import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { In } from 'typeorm';
import * as _Class from './Classes';
import { IMetric, Virtualization } from './Classes';
import { ClassKey } from "@const/class.constants";;;
import { MetricsWrapper } from './MetricsWrapper';
import { TableGenerator } from './TableGenerator';
import { App } from '@xormon/service/configuration/App';
import { getSchemaOptions } from "../../entity/metrics/CustomSchema";

export interface MetricSimpleItem {
  [key: string]: number;
}

export interface MetricItem {
  [key: string]: {
    [key: string]: number;
  };
}

export interface ParentType {
  label: string;
  subsystem: string;
  hasPage: boolean;
}

interface MetricTimeseriesItem {
  [key: string]: {
    [key: string]: number;
  };
}

interface ItemGroup {
  [hwType: string]: string[];
}

export class Metric {
  static readonly INTERVAL_1_M = 1;
  static readonly INTERVAL_5_M = 5;
  static readonly INTERVAL_1_H = 60;
  static readonly INTERVAL_6_H = 360;
  static readonly INTERVAL_1_D = 1440;

  static readonly SCHEMA = 'metrics.';

  static readonly LOCF: number = 2;

  private uuids: string[] = [];
  private itemGroups: ItemGroup = {};
  private metric: string;
  private hw_type: string;
  private subsystem: string;
  private class: string;
  private initialized: boolean = false;
  private exists: boolean = true;
  private entityManager = getDataSource();

  constructor(metric: string, items?: string[]) {
    this.metric = metric;
    this.uuids = items ? items : [];
  }

  isMultiStorage(): boolean {
    return Object.keys(this.itemGroups).length >= 2;
  }

  isStorage() : boolean {
    return this.class !== undefined && this.class === 'storage';
  }

  getHwType() : string {
    return this.hw_type;
  }

  getSubsystem() : string {
    return this.subsystem;
  }

  getClass() : string {
    return this.class;
  }

  async init() {
    this.initialized = true;

    // check item
    const find = await this.findHwTypeAndSubsystem();
    if (!find) {
      this.exists = false;
      return false;
    }

    if (Object.keys(this.itemGroups).length === 0) {
      // check table & metric
      try {
        const repository = getDataSource().getRepository('metrics.metrics_' + this.hw_type + '_' + this.subsystem);
        const columns = repository.metadata.columns.map((column) => {
          return column.propertyName;
        });

        if (!columns.includes(this.metric)) {
          this.exists = false;
          return false;
        }
      } catch (e) {
        console.error('No repository for hw type: ' + this.hw_type + ', subsystem: ' + this.subsystem);
        return false;
      }
    }

    return true;
  }

  addItem(item_id: string) {
    this.uuids.push(item_id);
  }

  async findHwTypeAndSubsystem(): Promise<boolean> {
    let item: ObjectItem;
    for (const uuid of this.uuids) {
      item = await this.entityManager.getRepository(ObjectItem).findOne({
        where: {
          item_id: uuid
        },
        relations: {
          hw_type_entity: true
        }
      });
      if (item) {
        this.hw_type = item.hw_type;
        this.subsystem = item.subsystem;
        this.class = item.hw_type_entity.class;
        break;
      }
    }
    if (item) {
      if (this.class == 'storage' || this.class == 'san') {
        const items = await this.entityManager.getRepository(ObjectItem).findBy({ item_id: In(this.uuids) });
        for (const oItem of items) {
          if (!this.itemGroups[oItem.hw_type]) {
            this.itemGroups[oItem.hw_type] = [];
          }
          this.itemGroups[oItem.hw_type].push(oItem.item_id);
        }
      } else {
        if (item.hasAgent && Object.keys(Virtualization.technology.linux.subsystems.server.metrics).includes(this.metric)) {
          this.hw_type = 'linux';
          this.subsystem = 'server';
        }
      }
      return true;
    } else {
      return false;
    }
  }

  async getDataFromTable(start: number, end: number) {
    if (!this.initialized) {
      await this.init();
    }
    if (this.exists) {
      let interval = Metric.getInterval(start, end);

      if (Object.keys(this.itemGroups).length >= 1) {
        let unionQuery: string = '';

        for (const hwType in this.itemGroups) {
          try {
            const repository = getDataSource().getRepository('metrics.metrics_' + hwType + '_' + this.subsystem);
            const columns = repository.metadata.columns.map((column) => {
              return column.propertyName;
            });
            if (!columns.includes(this.metric)) {
              continue;
            }
          } catch (e) {
            console.error('No repository for hw type: ' + hwType + ', subsystem: ' + this.subsystem);
            continue;
          }

          const metadata = getSchemaOptions(`metrics_${hwType}_${this.subsystem}`);
          const hasMax = Object.values(metadata.columns).findIndex((c: any) => c.metricType === 'max') !== -1;

          let table: string;
          let timeColumn: string = 'bucket';
          if (interval === Metric.INTERVAL_1_M) {
            if (metadata.override?.minInterval === Metric.INTERVAL_5_M) {
              table = Metric.SCHEMA + 'metrics_' + hwType + '_' + this.subsystem + '_5m';
              interval = Metric.INTERVAL_5_M;
            } else {
              table = Metric.SCHEMA + 'metrics_' + hwType + '_' + this.subsystem + '_1m';
              interval = Metric.INTERVAL_1_M;
            }
          } else if (interval === Metric.INTERVAL_5_M) {
            table = Metric.SCHEMA + 'metrics_' + hwType + '_' + this.subsystem + '_5m';
          } else if (interval === Metric.INTERVAL_1_H) {
            table = Metric.SCHEMA + 'metrics_' + hwType + '_' + this.subsystem + '_1h';
          } else if (interval === Metric.INTERVAL_6_H) {
            table = Metric.SCHEMA + 'metrics_' + hwType + '_' + this.subsystem + '_6h';
          } else {
            table = Metric.SCHEMA + 'metrics_' + hwType + '_' + this.subsystem + '_1d';
          }

          let dbArray = '(\'\', ';
          for (const [i, value] of this.itemGroups[hwType].entries()) {
            if (i === this.itemGroups[hwType].length - 1) {
              dbArray += "'" + value + "')";
            } else {
              dbArray += "'" + value + "',";
            }
          }

          let fn = hasMax && Object.keys(metadata.columns).filter(key => metadata.columns[key].metricType === 'max').includes(this.metric) ? 'max' : 'avg';

          if (unionQuery.length === 0) {
            unionQuery +=
              "(SELECT time_bucket_gapfill('" +
              interval +
              ' minute\', ' + timeColumn + ') AS newTime, ' + fn + '(value) as value, item_id FROM ( SELECT ' + timeColumn + ', "' +
              this.metric +
              '" as value, item_id FROM ' +
              table +
              " WHERE " + timeColumn + " >= '" +
              new Date(start * 1000).toISOString() +
              "' AND " + timeColumn + " < '" +
              new Date(end * 1000).toISOString() +
              "' AND item_id IN " +
              dbArray +
              ') AS query GROUP BY item_id, newTime ORDER BY newTime ASC) ';
          } else {
            unionQuery +=
              "UNION (SELECT time_bucket_gapfill('" +
              interval +
              ' minute\', ' + timeColumn + ') AS newTime, ' + fn + '(value) as value, item_id FROM ( SELECT ' + timeColumn + ', "' +
              this.metric +
              '" as value, item_id FROM ' +
              table +
              " WHERE " + timeColumn + " >= '" +
              new Date(start * 1000).toISOString() +
              "' AND " + timeColumn + " < '" +
              new Date(end * 1000).toISOString() +
              "' AND item_id IN " +
              dbArray +
              ') AS query GROUP BY item_id, newTime ORDER BY newTime ASC) ';
          }
        }

        let result = [];
        if (process.env['APP_DEBUG'] && process.env['APP_DEBUG'] === 'true' ? true : false) {
          const started = new Date().getTime();
          result = await this.entityManager.query(unionQuery);
          console.debug("[UnionMetricsSelect] : " + (new Date().getTime() - started)/1000 + " sec.");
        } else {
          result = await this.entityManager.query(unionQuery);
        }

        result.sort((a, b) => (a.newtime > b.newtime ? 1 : -1));
        return result;
      } else {
        const metadata = getSchemaOptions(`metrics_${this.hw_type}_${this.subsystem}`);
        const hasMax = Object.values(metadata.columns).findIndex((c: any) => c.metricType === 'max') !== -1;

        let table: string;
        let timeColumn: string = 'bucket';
        if (interval === Metric.INTERVAL_1_M) {
          if (metadata.override?.minInterval === Metric.INTERVAL_5_M) {
            table = Metric.SCHEMA + 'metrics_' + this.hw_type + '_' + this.subsystem + '_5m';
            interval = Metric.INTERVAL_5_M;
          } else {
            table = Metric.SCHEMA + 'metrics_' + this.hw_type + '_' + this.subsystem + '_1m';
            interval = Metric.INTERVAL_1_M;
          }
        } else if (interval === Metric.INTERVAL_5_M) {
          table = Metric.SCHEMA + 'metrics_' + this.hw_type + '_' + this.subsystem + '_5m';
        } else if (interval === Metric.INTERVAL_1_H) {
          table = Metric.SCHEMA + 'metrics_' + this.hw_type + '_' + this.subsystem + '_1h';
        } else if (interval === Metric.INTERVAL_6_H) {
          table = Metric.SCHEMA + 'metrics_' + this.hw_type + '_' + this.subsystem + '_6h';
        } else {
          table = Metric.SCHEMA + 'metrics_' + this.hw_type + '_' + this.subsystem + '_1d';
        }

        let dbArray:string
        dbArray = this.uuids.length > 0 ? '(\'\', ' : '(';
        for (const [i, value] of this.uuids.entries()) {
          if (i === this.uuids.length - 1) {
            dbArray += "'" + value + "')";
          } else {
            dbArray += "'" + value + "',";
          }
        }

        let fn = hasMax && Object.values(metadata.columns).findIndex((c: any) => c.metricType === 'max' && c.name === this.metric) !== -1 ? 'max' : 'avg';

        const selectQuery =
          'SELECT ' + timeColumn + ' as newTime, ' +
          this.metric +
          ' as value, item_id FROM ' +
          table +
          " WHERE " + timeColumn + " >= '" +
          new Date(start * 1000).toISOString() +
          "' AND " + timeColumn + " < '" +
          new Date(end * 1000).toISOString() +
          "' AND item_id IN " +
          dbArray;

        //console.log(selectQuery);

        const selectQuery2 =
          "SELECT time_bucket_gapfill('" +
          interval +
          ' minute\', ' + timeColumn + ') AS newTime, ' + fn + '(value) as value, item_id FROM ( SELECT ' + timeColumn + ', "' +
          this.metric +
          '" as value, item_id FROM ' +
          table +
          " WHERE " + timeColumn + " >= '" +
          new Date(start * 1000).toISOString() +
          "' AND " + timeColumn + " < '" +
          new Date(end * 1000).toISOString() +
          "' AND item_id IN " +
          dbArray +
          ') AS query GROUP BY item_id, newTime ORDER BY newTime ASC';

        //console.log(selectQuery2);

        if (process.env['APP_DEBUG'] && process.env['APP_DEBUG'] === 'true' ? true : false) {
          const started = new Date().getTime();
          const result = await this.entityManager.query(selectQuery2);
          console.debug("[SingleMetricsSelect] " + table + " : " + (new Date().getTime() - started)/1000 + " sec.");
          return result;
        }
        return await this.entityManager.query(selectQuery2);
      }
    } else {
      return [];
    }
  }

  async getDataFromBucket(start: number, end: number) {
    if (!this.initialized) {
      await this.init();
    }

    if (this.exists) {
      return await this.getDataFromTable(start, end);
    } else {
      return [];
    }


    const now = new Date().getTime();
    const config = bucketConfig();
    let interval = Metric.getInterval(start, end);
    let table: string;
    let table_interval: number;

    if (now - (config.bucketing_interval + 2) * 60 * 60 * 1000 < start * 1000) {
      return await this.getGapFill('avg', 5, new Date(start * 1000).toISOString(), new Date(end * 1000).toISOString());
    } else {
      if (now - config.bucket_5m_retention * 30 * 24 * 60 * 60 * 1000 < start * 1000) {
        table_interval = Metric.INTERVAL_5_M;
      } else if (now - config.bucket_1h_retention * 30 * 24 * 60 * 60 * 1000 < start * 1000) {
        table_interval = Metric.INTERVAL_1_H;
      } else if (now - config.bucket_6h_retention * 30 * 24 * 60 * 60 * 1000 < start * 1000) {
        table_interval = Metric.INTERVAL_6_H;
      } else {
        table_interval = Metric.INTERVAL_1_D;
      }
    }
    if (table_interval > interval) {
      interval = table_interval;
    }
    if (interval === Metric.INTERVAL_5_M) {
      table = 'metrics_5m';
    } else if (interval === Metric.INTERVAL_1_H) {
      table = 'metrics_1h';
    } else if (interval === Metric.INTERVAL_6_H) {
      table = 'metrics_6h';
    } else {
      table = 'metrics_1d';
    }

    let dbArray = '(\'\', ';
    for (const [i, value] of this.uuids.entries()) {
      if (i === this.uuids.length - 1) {
        dbArray += "'" + value + "')";
      } else {
        dbArray += "'" + value + "',";
      }
    }

    const selectQuery =
      "SELECT time AS newTime, (data->>'" +
      this.metric +
      "')::numeric as value, item_id FROM " +
      table +
      " WHERE time >= '" +
      new Date(start * 1000).toISOString() +
      "' AND time < '" +
      new Date(end * 1000).toISOString() +
      "' AND item_id IN " +
      dbArray +
      ' GROUP BY item_id, newTime ORDER BY newTime ASC';
    if (now - (config.bucketing_interval + 2) * 60 * 60 * 1000 < end * 1000) {
      const pure_data = this.getGapFill(
        'avg',
        interval,
        new Date(now - config.bucketing_interval * 60 * 60 * 1000).toISOString(),
        new Date(end * 1000).toISOString()
      );
      let data = await this.entityManager.query(selectQuery);
      return data.concat(await pure_data);
    } else {
      return await this.entityManager.query(selectQuery);
    }
  }

  async getGapFill(func: string, interval: number, start: string, end: string) {
    let dbArray = '(\'\', ';
    for (const [i, value] of this.uuids.entries()) {
      if (i === this.uuids.length - 1) {
        dbArray += "'" + value + "')";
      } else {
        dbArray += "'" + value + "',";
      }
    }
    const selectQuery =
      "SELECT time_bucket_gapfill('" +
      interval +
      " minute', time) AS newTime, " +
      func +
      "((data->>'" +
      this.metric +
      "')::numeric) as value, item_id FROM metrics WHERE time >= '" +
      start +
      "' AND time < '" +
      end +
      "' AND item_id IN " +
      dbArray +
      ' GROUP BY item_id, newTime';
    //console.log(selectQuery);
    return await this.entityManager.query(selectQuery);
  }

  async getMetricTimeseriesItem(
    func: string,
    interval: number,
    start: string,
    end: string,
    locale: boolean = false
  ): Promise<MetricTimeseriesItem> {
    const metrics = await this.getGapFill(func, interval, start, end);

    let timeseriesItems: MetricTimeseriesItem = {};
    for (const metric of metrics) {
      if (!timeseriesItems[metric.item_id]) {
        timeseriesItems[metric.item_id] = {};
      }
      if (locale) {
        timeseriesItems[metric.item_id][this.toLocaleDateTime(metric.newtime)] = parseInt(metric.value);
      } else {
        timeseriesItems[metric.item_id][new Date(metric.newtime).toISOString()] = parseInt(metric.value);
      }
    }

    return timeseriesItems;
  }

  async getWithOperator(operator: string, value:number, start:number, end:number, any: boolean = false, overrideInterval?: 1 | 5 | 60 | 360 | 1440): Promise<MetricSimpleItem> {
    if (!this.initialized) {
      await this.init();
    }

    if (!this.exists) {
      return {};
    }

    const startTime = new Date(start*1000).toISOString();
    const endTime = new Date(end*1000).toISOString();

    let dbArray = '(\'\', ';
    for (const [i, value] of this.uuids.entries()) {
      if (i === this.uuids.length - 1) {
        dbArray += "'" + value + "')";
      } else {
        dbArray += "'" + value + "',";
      }
    }

    let op:string;
    let fn:string;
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

    let items: MetricSimpleItem = {};
    //const selectQuery = 'select * from (select distinct(item_id), max("' + this.metric + '") as max from metrics.metrics_' + this.hw_type + '_' + this.subsystem + '_1h group by item_id) as subselect where subselect.max '+ op + ' ' + value;

    let unionQuery = '';

    if (Object.keys(this.itemGroups).length >= 1) {
      for (const hwType in this.itemGroups) {
        const table = overrideInterval
          ? await MetricsWrapper.getTableByInterval(hwType, this.subsystem, overrideInterval)
          : await MetricsWrapper.getTable(hwType, this.subsystem, start, end);

        const repository = getDataSource().getRepository(`metrics.metrics_${hwType}_${this.subsystem}`);
        const columns = repository.metadata.columns.map((column) => {
          return column.propertyName;
        });

        if (!columns.includes(this.metric)) {
          continue;
        }

        let dbArray = '(\'\', ';
        for (const [i, value] of this.itemGroups[hwType].entries()) {
          if (i === this.itemGroups[hwType].length - 1) {
            dbArray += "'" + value + "')";
          } else {
            dbArray += "'" + value + "',";
          }
        }

        if (unionQuery.length === 0) {
          unionQuery += '(select distinct(item_id), ' + fn + '("' + this.metric + '") as mValue from ' + table + ' where item_id IN '+dbArray+' and bucket >= \''+startTime+'\' and bucket <= \''+endTime+'\' group by item_id)';
        } else {
          unionQuery += 'UNION (select distinct(item_id), ' + fn + '("' + this.metric + '") as mValue from ' + table + ' where item_id IN '+dbArray+' and bucket >= \''+startTime+'\' and bucket <= \''+endTime+'\' group by item_id)';
        }
      }
    } else {
      const table = overrideInterval
        ? await MetricsWrapper.getTableByInterval(this.hw_type, this.subsystem, overrideInterval)
        : await MetricsWrapper.getTable(this.hw_type, this.subsystem, start, end);

      let dbArray = '(\'\', ';
      for (const [i, value] of this.uuids.entries()) {
        if (i === this.uuids.length - 1) {
          dbArray += "'" + value + "')";
        } else {
          dbArray += "'" + value + "',";
        }
      }

      if (unionQuery.length === 0) {
        unionQuery += '(select distinct(item_id), ' + fn + '("' + this.metric + '") as mValue from ' + table + ' where item_id IN '+dbArray+' and bucket >= \''+startTime+'\' and bucket <= \''+endTime+'\' group by item_id)';
      } else {
        unionQuery += 'UNION (select distinct(item_id), ' + fn + '("' + this.metric + '") as mValue from ' + table + ' where item_id IN '+dbArray+' and bucket >= \''+startTime+'\' and bucket <= \''+endTime+'\' group by item_id)';
      }

    }

    if (unionQuery === '') {
      return {};
    }

    const fnQuery = "select * from (" + unionQuery + ") as subquery where subquery.mValue " + op + " '" + value + "'";
    //console.log(fnQuery);
    const values = await this.entityManager.query(fnQuery);

    for (const value of values) {
      items[value.item_id] = value.mValue;
    }

    return items;
  }

  async getAverage(interval: number): Promise<MetricSimpleItem> {
    let dbArray = '(\'\', ';
    for (const [i, value] of this.uuids.entries()) {
      if (i === this.uuids.length - 1) {
        dbArray += "'" + value + "')";
      } else {
        dbArray += "'" + value + "',";
      }
    }

    let items: MetricSimpleItem = {};

    const selectQuery =
      "select distinct on (item_id) item_id, time_bucket_gapfill('" +
      interval +
      " minute', time) AS newTime, avg((data->>'" +
      this.metric +
      "')::numeric) as value FROM metrics WHERE item_id in " +
      dbArray +
      " and time >= NOW() - INTERVAL '" +
      interval +
      " MINUTE' and time <= NOW() GROUP BY item_id, newTime";

    const averages = await this.entityManager.query(selectQuery);

    for (const average of averages) {
      items[average.item_id] = average.value;
    }

    return items;
  }

  async getAverageFromTable(interval: number): Promise<MetricSimpleItem> {
    if (!this.initialized) {
      await this.init();
    }

    if (!this.exists) {
      return {};
    }

    let items: MetricSimpleItem = {};
    let averages;

    if (Object.keys(this.itemGroups).length >= 1) {
      let unionQuery: string = '';

      for (const hwType in this.itemGroups) {
        const repository = getDataSource().getRepository('metrics.metrics_' + hwType + '_' + this.subsystem);
        const columns = repository.metadata.columns.map((column) => {
          return column.propertyName;
        });
        if (!columns.includes(this.metric)) {
          continue;
        }

        let dbArray = '(\'\', ';
        for (const [i, value] of this.itemGroups[hwType].entries()) {
          if (i === this.itemGroups[hwType].length - 1) {
            dbArray += "'" + value + "')";
          } else {
            dbArray += "'" + value + "',";
          }
        }

        if (unionQuery.length === 0) {
          unionQuery +=
            "(SELECT item_id, time_bucket('" +
            interval +
            ' minute\', bucket) AS interval, last("' +
            this.metric +
            '", bucket) FROM ' +
            Metric.SCHEMA +
            'metrics_' +
            hwType +
            '_' +
            this.subsystem +
            "_1h WHERE bucket > now () - INTERVAL '" +
            (interval + 60) +
            " minute' GROUP BY item_id, bucket ORDER BY interval DESC) ";
        } else {
          unionQuery +=
            "UNION (SELECT item_id, time_bucket('" +
            interval +
            ' minute\', bucket) AS interval, last("' +
            this.metric +
            '", bucket) FROM ' +
            Metric.SCHEMA +
            'metrics_' +
            hwType +
            '_' +
            this.subsystem +
            "_1h WHERE bucket > now () - INTERVAL '" +
            (interval + 60) +
            " minute' GROUP BY item_id, bucket ORDER BY interval DESC) ";
        }
      }

      averages = await this.entityManager.query(unionQuery);
    } else {
      let dbArray = '(\'\', ';
      for (const [i, value] of this.uuids.entries()) {
        if (i === this.uuids.length - 1) {
          dbArray += "'" + value + "')";
        } else {
          dbArray += "'" + value + "',";
        }
      }

      const selectQuery =
        "SELECT item_id, time_bucket('" +
        interval +
        ' minute\', bucket) AS interval, last("' +
        this.metric +
        '", bucket) FROM ' +
        Metric.SCHEMA +
        'metrics_' +
        this.hw_type +
        '_' +
        this.subsystem +
        "_1h WHERE bucket > now () - INTERVAL '" +
        (interval + 60) +
        " minute' GROUP BY item_id, bucket ORDER BY interval DESC;";
      averages = await this.entityManager.query(selectQuery);
    }

    for (const average of averages) {
      items[average.item_id] = average.last;
    }

    return items;
  }

  async getAverageAndMaxFromTable(interval: number): Promise<MetricItem> {
    if (!this.initialized) {
      await this.init();
    }

    if (!this.exists) {
      return {};
    }

    const bucket = interval >= 129600 ? '6h' : '1h';

    let items: MetricItem = {};
    let values;

    if (Object.keys(this.itemGroups).length >= 1) {
      let unionQuery: string = '';

      for (const hwType in this.itemGroups) {
        const repository = getDataSource().getRepository('metrics.metrics_' + hwType + '_' + this.subsystem);
        const columns = repository.metadata.columns.map((column) => {
          return column.propertyName;
        });
        if (!columns.includes(this.metric)) {
          continue;
        }

        let dbArray = '(\'\', ';
        for (const [i, value] of this.itemGroups[hwType].entries()) {
          if (i === this.itemGroups[hwType].length - 1) {
            dbArray += "'" + value + "')";
          } else {
            dbArray += "'" + value + "',";
          }
        }

        if (unionQuery.length === 0) {
          unionQuery +=
            '(SELECT item_id, avg("' +
            this.metric +
            '") as avg, max("' +
            this.metric +
            '") as max FROM ' +
            Metric.SCHEMA +
            'metrics_' +
            hwType +
            '_' +
            this.subsystem +
            '_' +
            bucket +
            " WHERE bucket > now () - INTERVAL '" +
            (interval + 60) +
            " minute' and item_id in " +
            dbArray +
            ' GROUP BY item_id, bucket ORDER BY interval DESC) ';
        } else {
          unionQuery +=
            'UNION (SELECT item_id, avg("' +
            this.metric +
            '") as avg, max("' +
            this.metric +
            '") as max FROM ' +
            Metric.SCHEMA +
            'metrics_' +
            hwType +
            '_' +
            this.subsystem +
            '_' +
            bucket +
            " WHERE bucket > now () - INTERVAL '" +
            (interval + 60) +
            " minute' and item_id in " +
            dbArray +
            ' GROUP BY item_id, bucket ORDER BY interval DESC) ';
        }
      }

      values = await this.entityManager.query(unionQuery);
    } else {
      let dbArray = '(\'\', ';
      for (const [i, value] of this.uuids.entries()) {
        if (i === this.uuids.length - 1) {
          dbArray += "'" + value + "')";
        } else {
          dbArray += "'" + value + "',";
        }
      }

      const selectQuery =
        'SELECT item_id, avg("' +
        this.metric +
        '") as avg, max("' +
        this.metric +
        '") as max FROM ' +
        Metric.SCHEMA +
        'metrics_' +
        this.hw_type +
        '_' +
        this.subsystem +
        '_' +
        bucket +
        " WHERE bucket > now () - INTERVAL '" +
        (interval + 60) +
        " minute' and item_id in " +
        dbArray +
        ' GROUP BY item_id ORDER BY item_id desc;';
      values = await this.entityManager.query(selectQuery);
    }

    for (const value of values) {
      items[value.item_id] = {
        avg: Math.round(+value.avg * 100) / 100,
        max: Math.round(+value.max * 100) / 100,
      };
    }

    return items;
  }

  async getLastValue(): Promise<MetricSimpleItem> {
    let dbArray = '(\'\', ';
    for (const [i, value] of this.uuids.entries()) {
      if (i === this.uuids.length - 1) {
        dbArray += "'" + value + "')";
      } else {
        dbArray += "'" + value + "',";
      }
    }

    let items: MetricSimpleItem = {};
    const selectQuery =
      "SELECT DISTINCT ON (item_id) item_id, time, data->>'" +
      this.metric +
      "' as value FROM metrics WHERE item_id IN " +
      dbArray +
      ' order by item_id, time DESC ';
    const lastValues = await this.entityManager.query(selectQuery);

    for (const lastValue of lastValues) {
      items[lastValue.item_id] = lastValue.value;
    }

    return items;
  }

  async getLastValueFromTable(): Promise<MetricSimpleItem> {
    if (!this.initialized) {
      await this.init();
    }

    if (!this.exists) {
      return {};
    }

    let values;
    let items: MetricSimpleItem = {};

    if (Object.keys(this.itemGroups).length >= 1) {
      let unionQuery: string = '';

      for (const hwType in this.itemGroups) {
        try {
          const repository = getDataSource().getRepository('metrics.metrics_' + hwType + '_' + this.subsystem);
          const columns = repository.metadata.columns.map((column) => {
            return column.propertyName;
          });
          if (!columns.includes(this.metric)) {
            continue;
          }
        } catch (e) {
          console.error('No repository for hw type: ' + hwType + ', subsystem: ' + this.subsystem);
          continue;
        }

        let dbArray = '(\'\', ';
        for (const [i, value] of this.itemGroups[hwType].entries()) {
          if (i === this.itemGroups[hwType].length - 1) {
            dbArray += "'" + value + "')";
          } else {
            dbArray += "'" + value + "',";
          }
        }

        if (unionQuery.length === 0) {
          unionQuery +=
            '(SELECT distinct on (item_id) item_id, time, ' +
            this.metric +
            ' as last FROM ' +
            Metric.SCHEMA +
            'metrics_' +
            hwType +
            '_' +
            this.subsystem +
            " WHERE time > now () - INTERVAL '6 hours' and item_id in " +
            dbArray +
            ' ORDER BY item_id, time DESC) ';
        } else {
          unionQuery +=
            'UNION (SELECT distinct on (item_id) item_id, time, ' +
            this.metric +
            ' as last FROM ' +
            Metric.SCHEMA +
            'metrics_' +
            hwType +
            '_' +
            this.subsystem +
            " WHERE time > now () - INTERVAL '6 hours' and item_id in " +
            dbArray +
            ' ORDER BY item_id, time DESC) ';
        }
      }
      values = await this.entityManager.query(unionQuery);
    } else {
      let dbArray = '(\'\', ';
      for (const [i, value] of this.uuids.entries()) {
        if (i === this.uuids.length - 1) {
          dbArray += "'" + value + "')";
        } else {
          dbArray += "'" + value + "',";
        }
      }

      const selectQuery =
        'SELECT distinct on (item_id) item_id, time, ' +
        this.metric +
        ' as last FROM ' +
        Metric.SCHEMA +
        'metrics_' +
        this.hw_type +
        '_' +
        this.subsystem +
        " WHERE time > now () - INTERVAL '6 hours' and item_id in " +
        dbArray +
        ' ORDER BY item_id, time desc;';
      values = await this.entityManager.query(selectQuery);
    }

    for (const lastValue of values) {
      items[lastValue.item_id] = lastValue.last;
    }

    return items;
  }

  static getInterval(start: number, end: number): number {
    let interval = Metric.INTERVAL_1_M;
    const length = end - start;
    if (length >= 60 * 60 * 24 * 90) {
      interval = Metric.INTERVAL_1_D;
    } else if (length >= 60 * 60 * 24 * 14) {
      interval = Metric.INTERVAL_6_H;
    } else if (length >= 60 * 60 * 24 * 1.5) {
      interval = Metric.INTERVAL_1_H;
    } else if (length >= 60 * 60 * 6) {
      interval = Metric.INTERVAL_5_M;
    }

    let table_interval: number;
    const now = new Date().getTime();
    const config = bucketConfig();
    if (now - (1 * 30 * 24 * 60 * 60 * 1000) < start * 1000) {
      table_interval = Metric.INTERVAL_1_M;
    //}
    //if (now - (config.bucketing_interval + 2) * 60 * 60 * 1000 < start * 1000) {
    //  table_interval = Metric.INTERVAL_5_M;
    } else {
      if (now - config.bucket_5m_retention * 30 * 24 * 60 * 60 * 1000 < start * 1000) {
        table_interval = Metric.INTERVAL_5_M;
      } else if (now - config.bucket_1h_retention * 30 * 24 * 60 * 60 * 1000 < start * 1000) {
        table_interval = Metric.INTERVAL_1_H;
      } else if (now - config.bucket_6h_retention * 30 * 24 * 60 * 60 * 1000 < start * 1000) {
        table_interval = Metric.INTERVAL_6_H;
      } else {
        table_interval = Metric.INTERVAL_1_D;
      }
    }
    if (table_interval > interval) {
      interval = table_interval;
    }

    return interval;
  }

  toLocaleDateTime(datetime: number) {
    const tzoffset = new Date(datetime).getTimezoneOffset() * 60000; //offset in milliseconds
    return new Date(datetime - tzoffset).toISOString().slice(0, -1);
  }

  static getLocf (metric, hwtype?, subsystem?, adjustForDataload: boolean = true) : number {
    if (App.isDemo()) { // Demo: fill gaps in the graph so lines stay connected
      return 1000;
    }
    let reverseExeptions = {
      ecs: {
        node: ['resp_t_r', 'resp_t_w', 'read', 'write', 'data_rate', 'read_tps', 'write_tps', 'tps_rate', 'error_tps'],
        vdc: ['resp_t_r', 'resp_t_w', 'read', 'write', 'data_rate', 'read_tps', 'write_tps', 'tps_rate', 'error_tps'],
        device: ['read', 'write', 'data_rate', 'resp_t_r', 'resp_t_w']
      }
    }

    let hourExeptions = {
      vmware: {
        datastore: ['disk_capacity', 'disk_used', 'disk_provisioned', 'disk_percent_used', 'free_space'],
      },
      hcp: {
        device: ['object_total', 'ingested'],
        tenant: [],
        namespace: []
      },
      ibmtsm: {
          activity: [],
          device: [],
          library: [],
          node: [],
          pool: [],
          volume: [],
      },
      timescaledb: {
        hw_type: [],
      },
      linux: {
        fs: ['fs_total', 'fs_used', 'fs_available', 'fs_usage'],
      },
      solaris: {
        fs: ['fs_total', 'fs_used', 'fs_available', 'fs_usage'],
      },
      oracledb: {
        datafile: ['capacity_used', 'capacity_total', 'capacity_free', 'capacity_percent'],
        tablespace: ['io_rate', 'write', 'read', 'rw_ratio', 'latency_read', 'latency_write', 'size', 'capacity_free', 'capacity_used', 'capacity_total', 'capacity_percent']
      }
      //,
      //sanbrcd: {
      //  'sanport': ['sfp_power_in', 'sfp_power_out'],
      //}
    }

    if (hwtype && subsystem && reverseExeptions[hwtype]) {
      const metricList = reverseExeptions[hwtype][subsystem] ? reverseExeptions[hwtype][subsystem] : [];
      if (metricList.includes(metric)) {
        return adjustForDataload ? Metric.LOCF : 1;
      } else {
        return adjustForDataload ? 15 : 12;
      }
    } else {
      if (hwtype && subsystem && hourExeptions[hwtype] && hourExeptions[hwtype][subsystem] &&
        (hourExeptions[hwtype][subsystem].length === 0 || hourExeptions[hwtype][subsystem].includes(metric))) {
          return adjustForDataload ? 15 : 4;
      }  else if (metric == "time_difference" || metric == "rss") {
        return 12;
      } else {
          return adjustForDataload ? Metric.LOCF : 1;
      }
    }
  }
  /**
   * @deprecated Use the method in MetricsWrapper.ts
   */
  static async getMetrics(hwType: string, subsystem: string, exclude: boolean = false) : Promise<_Class.IMetric[]> {
    return MetricsWrapper.getMetrics(hwType, subsystem, 'customGroup');
  }

  /**
   * @deprecated Use the method in MetricsWrapper.ts
   */
  static getHeatmapLabels(_class: ClassKey, hwType: string, subsystem: string) :  {[key: string]: string} {
    return MetricsWrapper.getHeatmapLabels(_class, hwType, subsystem);
  }

  /**
   * @deprecated Use the method in MetricsWrapper.ts
   */
  static getMetric(_class: ClassKey, hwType: string, subsystem: string, metric: string) : Partial<IMetric> {
   return MetricsWrapper.getMetric(_class, hwType, subsystem, metric);
  }

  /**
   * @deprecated Use the method in MetricsWrapper.ts
   */
  static async getMetricFindClass(hwType: string, subsystem: string, metric: string) : Promise<Partial<IMetric>> {
    return MetricsWrapper.getMetricFindClass(hwType, subsystem, metric);
  }

  /**
   * @deprecated Use the method in MetricsWrapper.ts
   */
  static getParent(_class: ClassKey, hwType: string, subsystem: string) : ParentType {
    return MetricsWrapper.getParent(_class, hwType, subsystem);
  }

  /**
   * @deprecated Use the method in MetricsWrapper.ts
   */
  static getParentInfo(_class: ClassKey, hwType: string, parent: string) : ParentType {
    return MetricsWrapper.getParentInfo(_class, hwType, parent);
  }
}
