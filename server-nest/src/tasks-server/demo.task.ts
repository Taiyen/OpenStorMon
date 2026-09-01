import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { getDataSource } from '@xormon/config/dataSource';
import { HealthStatus } from '@xormon/entity/healthStatus.entity';
import { HwType } from '@xormon/entity/hwType.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { LoggerFactory } from '@xormon/service/log/WinstonLogger';
import { Between, In, IsNull, Not, Repository } from 'typeorm';
import * as winston from 'winston';


@Injectable()
export class DemoTask implements OnApplicationShutdown {

  private winstonLogger:winston.Logger;

  constructor(
    @InjectRepository(HwType) private hwTypesRepository: Repository<HwType>,
    @InjectRepository(HealthStatus) private healthStatusRepository: Repository<HealthStatus>,
  ) {
    this.winstonLogger = LoggerFactory('demo');
  }

  onApplicationShutdown(signal?: string) {
    this.winstonLogger.close();
  }

  @Cron(CronExpression.EVERY_HOUR)
  async updateHealthStatus() {
    if (!process.env['APP_DEMO']) {
      return;
    }

    const query = `
      UPDATE health_status
      SET updated_at = NOW()
  ` ;

    try {
      this.winstonLogger.log("info", "*** Running health status update task. ***");
      await getDataSource().getRepository(HealthStatus).query(query);
    } catch (error) {
      this.winstonLogger.log("error", `Error updating health status records: ${error.message}`);
    }
    this.winstonLogger.log("info", "*** Finished health status update task. ***");
  }

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async updateData() {
    if (!process.env['APP_DEMO']) {
      return
    }
    this.winstonLogger.log("info", "*** Running demo task. ***");

    const hwTypes = await this.hwTypesRepository.find({
      relations: {
        subsystems: true
      }
    });

    for (const hwType of hwTypes) {
      for (const subsystem of hwType.subsystems) {
        const tablename = `metrics_${hwType.hw_type}_${subsystem.subsystem}`;

        try {
          // table check
          if (!await this.isTableExists(tablename)) {
            continue;
          }
          this.winstonLogger.log("info", `[${tablename}] start`);

          // entity check
          const entity = getDataSource().manager.connection.entityMetadatas.find(ent => ent.tableName === tablename);
          if (!entity) {
            this.winstonLogger.log("info", `[${tablename}] skipped (no entity found)`);
            continue;
          }

          // data check
          const lastRow = await this.getLastRow(tablename);
          if (!lastRow) {
            this.winstonLogger.log("info", `[${tablename}] skipped (no data found)`);
            continue;
          }

          const end = new Date(lastRow.time).toISOString();
          const start = this.getStartTime(end);

          // day difference
          const difference = Math.round((new Date().getTime() - new Date(end).getTime()) / (24 * 60 * 60 * 1000))

          if (difference < -1) {
            this.winstonLogger.log("info", `[${tablename}] skipped (enough data in the future)`);
            continue;
          }

          const data = await getDataSource().getRepository(`metrics.${tablename}`).findBy({
            time: Between(
              start,
              end
            )
          });

          for (let day = 1; day <= (difference+2); day++) {
            this.winstonLogger.log("info", `[${tablename}] import day ${day}`);

            // modify date
            for (const timepoint of data) {
              const time = new Date(timepoint.time);
              time.setUTCDate(time.getUTCDate() + 1);
              timepoint.time = time.toISOString();
            }

            // Use smaller chunk for Postgres to avoid QueryFailedError: bind message (Postgres table has more than 100 columns)
            const chunk = hwType.hw_type === 'postgres' ? 100 : 1000;

            for (let index = 0; index < data.length; index += chunk) {
              const toSaveChunk = data.slice(index, index + chunk);

              await getDataSource().getRepository("metrics." + tablename).createQueryBuilder().insert().values(toSaveChunk).orIgnore().execute();
            }
            this.winstonLogger.log("info", `[${tablename}] saved`);
          }

          // update updated_at
          const items = await getDataSource().getRepository(ObjectItem).findBy({
            subsystem: subsystem.subsystem,
            hw_type: hwType.hw_type
          })
          for (const item of items) {
            item.updatedAt = new Date();
          }
          await getDataSource().getRepository(ObjectItem).save(items);

          const itemIds = items.map(item => item.item_id);
          const relations = await getDataSource().getRepository(ItemRelation).findBy({
            child: In(itemIds),
            parent: In(itemIds)
          });
          for (const relation of relations) {
            relation.updatedAt = new Date();
          }
          await getDataSource().getRepository(ItemRelation).save(relations);

          this.winstonLogger.log("info", `[${tablename}] time updated`);

          this.winstonLogger.log("info", `[${tablename}] finished`);

        } catch(e) {
          this.winstonLogger.log("error", `[${tablename}] error: ${e}`);
        }
      }
    }

    this.winstonLogger.log("info", `*** End demo task. ***`);
  }

  async getLastRow(table: string) {
    return await getDataSource().getRepository(`metrics.${table}`).findOne({
      where: {
        time: Not(IsNull()) // findOne needs where
      },
      order: {
        time: 'DESC'
      }
    });
  }

  async isTableExists(table: string) {
    return (await getDataSource().query(`
      SELECT EXISTS (
        SELECT FROM
            pg_tables
        WHERE
            schemaname = 'metrics' AND
            tablename  = '${table}'
        );
    `))[0]['exists'];
  };

  getStartTime(endTime: string): string {
    const end = new Date(endTime);
    const date = new Date();
    date.setDate(end.getDate() - 1);
    return date.toISOString();
  }

  // Old updateData by Slavo
  // @Cron(CronExpression.EVERY_DAY_AT_1AM)
  // @Cron(CronExpression.EVERY_MINUTE)
  // async updateData() {
  //   if (!process.env['APP_DEMO']) {
  //     return
  //   }
  //   this.winstonLogger.log("info", "*** Running demo task. ***");

  //   const hwTypes = await this.hwTypesRepository.find({
  //     relations: {
  //       subsystems: true
  //     }
  //   });

  //   for (const hwType of hwTypes) {
  //     if ((hwType.class === 'storage' || hwType.class === 'san') && hwType.subsystems.find(subsys => subsys.subsystem === 'device') === undefined) {
  //       hwType.subsystems.push({
  //         label: 'Device',
  //         subsystem: 'device',
  //         hw_type: hwType.hw_type,
  //         properties: {}
  //       })
  //     }
  //     for (const subsystem of hwType.subsystems) {
  //       try {
  //         const tableName = "metrics.metrics_" + hwType.hw_type + "_" + subsystem.subsystem;
  //         const lastEntry = await getDataSource()
  //           .getRepository(tableName)
  //           .createQueryBuilder()
  //           .select()
  //           .orderBy('time', "DESC", "NULLS LAST")
  //           .limit(1)
  //           .getOne();
  //         if (lastEntry === null) {
  //           this.winstonLogger.log("info", hwType.label + " [metrics] [" + subsystem.label + "] skipped (no data found)");
  //           continue;
  //         }
  //         const end = new Date(lastEntry.time);
  //         // We will take the (non included) end point to be 1 minute after last entry, in order to include sets of records ending at 23:59
  //         end.setMinutes(end.getMinutes() + 1)
  //         end.setHours(0, 0, 0, 0);

  //         const start = new Date(end);
  //         start.setDate(start.getDate() - 1);

  //         const metrics = await getDataSource()
  //           .getRepository(tableName)
  //           .createQueryBuilder()
  //           .select()
  //           .where("time >= \'"+start.toISOString()+"\'")
  //           .andWhere("time < \'"+end.toISOString()+"\'")
  //           .getMany()

  //         if (!metrics[0]) {
  //           this.winstonLogger.log("error", hwType.label + " [metrics] [" + subsystem.label + "] skipped (no data found within limit)");
  //           continue;
  //         }

  //         const today = new Date();
  //         today.setHours(0, 0, 0, 0);
  //         const MILISECONDS_PER_DAY = 24 * 60 * 60 * 1000;
  //         const DAYS_IN_FUTURE = 1;
  //         const limit = (today.valueOf() - start.valueOf()) / MILISECONDS_PER_DAY + DAYS_IN_FUTURE;
  //         if (limit < 1) {
  //           this.winstonLogger.log("info", hwType.label + " [metrics] [" + subsystem.label + "] skipped (no need to copy data)");
  //         }

  //         for (let day = 1; day <= limit; day++) {

  //           let insert = "INSERT INTO "+ tableName +" (";
  //           let first = true;
  //           for (const key of Object.keys(metrics[0])) {
  //             if (first) {
  //               insert += "\"" + key + "\"";
  //               first = false;
  //             } else {
  //               insert += ", \"" + key + "\"";
  //             }
  //           }
  //           insert += ") VALUES ";

  //           let firstValue = true;
  //           for (const index in metrics) {
  //             if (firstValue) {
  //               insert += "(";
  //               firstValue = false;
  //             } else {
  //               insert += ",(";
  //             }
  //             let first = true;
  //             for (const key of Object.keys(metrics[index])) {
  //               if (first) {
  //                 const time = new Date(metrics[index][key]);
  //                 time.setDate(time.getDate() + day);
  //                 insert += "\'" + time.toUTCString() + "\'";
  //                 first = false;
  //               } else {
  //                 if (metrics[index][key] === '') {
  //                   insert += ", \'\'";
  //                 } else if (isNaN(metrics[index][key])) {
  //                   insert += ", \'" + metrics[index][key] + "\'";
  //                 } else {
  //                   insert += ", " + metrics[index][key] + "";
  //                 }
  //               }
  //             }
  //             insert += ") ";
  //           }

  //           insert += "ON CONFLICT (item_id, time) DO NOTHING;"

  //           await getDataSource().query(insert);
  //           this.winstonLogger.log("info", hwType.label + " [metrics] [" + subsystem.label + "] [day " + day + "] inserted");
  //         }
  //       } catch(e) {
  //         this.winstonLogger.log("error", hwType.label + " [metrics] [" + subsystem.label + "] error: " + e)
  //       }
  //     }
  //   }
  // }
}
