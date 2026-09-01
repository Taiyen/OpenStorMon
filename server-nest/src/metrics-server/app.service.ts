import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MetricsBodyDTO } from '@xormon/dto/metricsBody.dto';
import { Aggregation } from '@xormon/entity/aggregation.entity';
import { XormonException } from '@xormon/exception/xormon.exception';
import { EntityManager, ObjectLiteral, Repository } from 'typeorm';

@Injectable()
export class AppService {
  private logger = new Logger(AppService.name);

  private compressedLimit = 2 * 24 * 60 * 60 * 1000;
  private _5minAggregationLimit = 60 * 60 * 1000;
  private futureTimestampLimit = 60 * 60 * 1000; // 1 hour

  constructor(
    @InjectEntityManager() private dataSource: EntityManager,
  ) { }

  async saveMetrics(metrics: MetricsBodyDTO[], hw_type?: string, subsystem?: string): Promise<number> {
    if (!hw_type || !subsystem) return 0;

    this.logger.log(`Saving ${metrics.length} perf rows for hw_type:${hw_type} and subsystem:${subsystem}`);

    const tableName = (suffix = '') => `metrics.metrics_${hw_type.toLowerCase()}_${subsystem.toLowerCase()}${suffix}`;

    const repository = this.dataSource.getRepository(tableName());
    const columns = repository.metadata.columns.map(c => c.propertyName);

    const repository2: Repository<ObjectLiteral> | null = this.dataSource.connection.hasMetadata(tableName('_1'))
      ? this.dataSource.getRepository(tableName('_1'))
      : null;
    const columns2 = repository2?.metadata.columns.map(c => c.propertyName) ?? [];

    const now = Date.now();
    const checkManualAggregation = [HwTypeKey.LINUX, HwTypeKey.WINDOWS].includes(hw_type as HwTypeKey);
    let manualAggregationTime: string | undefined;

    const table2data: ObjectLiteral[] = [];
    const table1data = metrics
      .filter((datapoint) => {
        const age = now - new Date(datapoint.time).getTime();
        if (age < -this.futureTimestampLimit) { // allow some future timestamps, but not too far in the future
          this.logger.warn(`FutureTimestampSkip [${hw_type} ${subsystem} ${datapoint.item_id}]: ${datapoint.time}`);
          return false;
        }
        if (age >= this.compressedLimit) {
          this.logger.warn(`CompressLimitSkip [${hw_type} ${subsystem} ${datapoint.item_id}]: ${age} > ${this.compressedLimit}`);
          return false;
        }
        if (!datapoint.item_id) return false;
        if (checkManualAggregation && manualAggregationTime === undefined && age >= this._5minAggregationLimit) {
          manualAggregationTime = datapoint.time;
        }
        return true;
      })
      .map((obj) => {
        const rObj: ObjectLiteral = { time: obj.time, item_id: obj.item_id, ...obj.data };
        if (columns2.length > 0) {
          const rObj2: ObjectLiteral = { time: obj.time, item_id: obj.item_id };
          for (const key of Object.keys(rObj)) {
            if (key === 'time' || key === 'item_id') continue;
            if (columns2.includes(key)) {
              rObj2[key] = rObj[key];
              delete rObj[key];
            }
          }
          table2data.push(rObj2);
        }
        return rObj;
      });

    let inserted = 0;
    const chunkSize = 1000;
    for (let i = 0; i < table1data.length; i += chunkSize) {
      const chunk1 = table1data.slice(i, i + chunkSize);
      const chunk2 = table2data.slice(i, i + chunkSize);

      if (i === 0) {
        const unknown = Object.keys(chunk1[0]).filter(k => !columns.includes(k));
        if (unknown.length > 0) {
          this.logger.warn(`Undefined metrics: ${unknown} in hw_type: ${hw_type} and subsystem: ${subsystem}`);
        }
      }

      try {
        const saved = await repository.createQueryBuilder().insert().values(chunk1).orIgnore().execute();
        if (repository2 && chunk2.length > 0) {
          await repository2.createQueryBuilder().insert().values(chunk2).orIgnore().execute();
        }
        inserted += saved.generatedMaps.length;
      } catch (e) {
        this.logger.error(e);
        this.logger.error(chunk1);
        throw new XormonException((e as Error).message, HttpStatus.BAD_REQUEST);
      }
    }

    this.logger.log(`Saved ${metrics.length} perf rows for hw_type:${hw_type} and subsystem:${subsystem}`);

    if (manualAggregationTime) {
      await this.dataSource.createQueryBuilder()
        .insert()
        .into(Aggregation)
        .values({ table: tableName(), time: new Date(manualAggregationTime) })
        .orIgnore()
        .execute();
    }

    return inserted;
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
    mag -= str.length;
    while (mag--) z += '0';
    return +(str + z);
  }
}
