import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectEntityManager, InjectRepository } from '@nestjs/typeorm';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { getDataSource } from '@xormon/config/dataSource';
import { Aggregation } from '@xormon/entity/aggregation.entity';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { EntityManager, In, Repository } from 'typeorm';

@Injectable()
export class MetricsService {
  private logger = new Logger(MetricsService.name);

  private compressedLimit = 2 * 24 * 60 * 60 * 1000;
  private _5minAggregationLimit = 60 * 60 * 1000;

  constructor(
    private configService: ConfigService,
    @InjectRepository(ItemProperty) private itemPropertiesRepository: Repository<ItemProperty>,
    @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
    @InjectRepository(Aggregation) private aggregationRepository: Repository<Aggregation>,
    @InjectEntityManager() private dataSource: EntityManager
  ) { }

  async saveMetrics(metrics: any[], hw_type?: string, subsystem?: string): Promise<number> {
    if (hw_type && subsystem) {
      const table = 'metrics.metrics_' + hw_type.toLowerCase() + '_' + subsystem.toLowerCase();
      const repository = this.dataSource.getRepository(table);
      const columns = repository.metadata.columns.map((column) => {
        return column.propertyName;
      });

      const now = new Date().getTime();
      let manualAggregationTime: string = undefined;
      const experimentMetrics = metrics.filter((obj) => {
        // manual aggregation trigger
        if (hw_type == HwTypeKey.LINUX && manualAggregationTime == undefined && now - new Date(obj.time).getTime() >= this._5minAggregationLimit) {
          manualAggregationTime = obj.time;
        }

        // skip old data
        if (now - new Date(obj.time).getTime() >= this.compressedLimit) {
          console.warn("CompressLimitSkip [" + hw_type + " " + subsystem + " " + obj.item_id + "]: " + (now - new Date(obj.time).getTime()) + " < " + this.compressedLimit);
          return false;
        }

        return true;
      }).map((obj) => {
        let rObj = {
          time: obj.time,
          item_id: obj.item_id,
          ...obj.data,
        };
        return rObj;
      });
      const chunk = 1000;
      let inserted = 0;
      for (let index = 0; index < experimentMetrics.length; index += chunk) {
        const toSaveChunk = experimentMetrics.slice(index, index + chunk);

        if (index === 0) {
          // intersection columns check
          let difference = Object.keys(toSaveChunk[0]).filter((firstItemEntry) => !columns.includes(firstItemEntry));
          if (difference.length >= 1) {
            this.logger.warn('Undefined metrics: ' + difference.toString() + ' in hw_type: ' + hw_type + ' and subsystem: ' + subsystem);
          }
        }

        //console.log(toSaveChunk);
        try {
          const saved = await repository.createQueryBuilder().insert().values(toSaveChunk).orIgnore().execute();
          inserted += saved.generatedMaps.length;
        } catch (e) {
          console.error(e);
          console.error(toSaveChunk);
        }
      }

      if (manualAggregationTime) {
        await this.aggregationRepository.createQueryBuilder().insert().into(Aggregation).values({
          table: table,
          time: new Date(manualAggregationTime)
        }).orIgnore().execute();
      }

      return inserted;
    } else {
      return 0;
    }
    //const chunk = 1000;
    //let inserted = 0;
    //for (let index = 0; index < metrics.length; index += chunk) {
    //  const toSaveChunk = metrics.slice(index, index + chunk);
    //  const saved = await getConnection().createQueryBuilder().insert().into(Metrics).values(toSaveChunk).orIgnore().execute();
    //  inserted += saved.generatedMaps.length;
    //}
    //return inserted;
  }

  async getMetricsGapFill(uuid, metric, start, end, interval, func): Promise<any> {
    const entityManager = getDataSource();

    const timeZone = this.configService.get<string>('APP_TIMEZONE') ? this.configService.get<string>('APP_TIMEZONE') : 'UTC';
    await entityManager.query("SET TIME zone '" + timeZone + "'");
    const selectQuery =
      "SELECT time_bucket_gapfill('" +
      interval +
      " minute', time) AS newTime, " +
      func +
      "((data->>'" +
      metric +
      "')::numeric) as value FROM metrics WHERE data ? '" +
      metric +
      "' AND item_id = '" +
      uuid +
      "' AND time >= '" +
      start +
      "' AND time < '" +
      end +
      "' GROUP BY newTime";

    return await entityManager.query(selectQuery);
  }

  async getMetricsGapFill2(uuids, metric, start, end, interval, func): Promise<any> {
    const entityManager = getDataSource();

    const timeZone = this.configService.get<string>('APP_TIMEZONE') ? this.configService.get<string>('APP_TIMEZONE') : 'UTC';
    await entityManager.query("SET TIME zone '" + timeZone + "'");
    const selectQuery =
      "SELECT time_bucket_gapfill('" +
      interval +
      " minute', time) AS newTime, " +
      func +
      "((data->>'" +
      metric +
      "')::numeric) as value, item_id FROM metrics WHERE data ? '" +
      metric +
      "' AND item_id IN " +
      uuids +
      " AND time >= '" +
      start +
      "' AND time < '" +
      end +
      "' GROUP BY item_id, newTime";

    return await entityManager.query(selectQuery);
  }

  async getValue(id: string, name: string): Promise<ItemProperty> {
    return this.itemPropertiesRepository.findOneBy({ item_id: id, property_name: name });
  }

  async getItem(id: string): Promise<ObjectItem> {
    return this.objectItemsRepository.findOneBy({ item_id: id });
  }

  async getItems(itemIds: string[], parentType?: string, withDeleted: boolean = false): Promise<ObjectItem[]> {
    if (!parentType) {
      return await this.objectItemsRepository.find({
        where: {
          item_id: In(itemIds)
        },
        withDeleted: withDeleted ? withDeleted : undefined
      });
    }

    let items: ObjectItem[] = [];

    if (itemIds.length > 65535) {
      let queryEntity = this.objectItemsRepository.createQueryBuilder("object_items")

      if (withDeleted) {
        queryEntity.withDeleted()
      }

      items = await queryEntity.where('object_items.item_id = ANY (:itemIds)', { itemIds: itemIds })
        .leftJoinAndSelect("object_items.parents", "parents")
        .getMany();
    } else {
      items = await this.objectItemsRepository.find({
        where: {
          item_id: In(itemIds),
        }, relations: {
          parents: {
            _parent: true
          }
        },
        withDeleted: withDeleted ? withDeleted : undefined
      });
    }

    let parents = parentType === 'server'
      ? ['server', 'node', 'esxi', 'host']
      : [parentType];

    for (const item of items) {
      item.parents = item.parents.filter((parent) => {
        return parent._parent && parents.includes(parent._parent.subsystem);
      });
    }

    return items;
  }

  // deprecated
  async getSubsystemMetrics(hw_type: string, subsystem?: string): Promise<[]> {
    return [];
  }

  // deprecated
  async saveMetricsDefinitions(definitions): Promise<number> {
    return null;
  }

  calculate(statistics, value) {
    statistics.sum += value;
    statistics.count += 1;
    statistics.avg = statistics.sum / statistics.count;
    statistics.min = statistics.min === null || statistics.min > value ? value : statistics.min;
    statistics.max = statistics.max === null || statistics.max < value ? value : statistics.max;
    return statistics;
  }

  toIso(datetime: number) {
    let time = new Date(datetime);
    return time.toISOString();
    //return this.dateFormat(time, "dddd, mmmm dS, yyyy, h:MM:ss TT");
  }

  toTimestamp(datetime: string, precision: number) {
    let time = new Date(datetime + ' UTC');
    return time.getTime() / 1000 - ((time.getTime() / 1000) % precision);
  }

  checkValue(value: any): number {
    if (isNaN(value) == true || value.length < 1) {
      return null;
    } else {
      return this.noExponents(value);
    }
  }

  noExponents(number: any): number {
    const data = String(number).split(/[eE]/);
    if (data.length == 1) return number;

    let z = '',
      sign = number < 0 ? '-' : '',
      str = data[0].replace('.', ''),
      mag = Number(data[1]) + 1;

    if (mag < 0) {
      z = sign + '0.';
      while (mag++) z += '0';
      return +(z + str.replace(/^\-/, ''));
    }
    if (mag < str.length) {
      let diff = str.length - mag,
        start = str.slice(0, str.length - diff),
        end = str.slice(-diff);
      return +(start + "." + end);
    }
    mag -= str.length;
    while (mag--) z += '0';
    return +(str + z);
  }
}
