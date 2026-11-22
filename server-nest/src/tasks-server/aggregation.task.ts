import { Injectable, OnApplicationShutdown } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { InjectRepository } from "@nestjs/typeorm";
import { getDataSource } from "@xormon/config/dataSource";
import { Aggregation } from "@entity/aggregation.entity";
import { LoggerFactory } from "@xormon/service/log/WinstonLogger";
import { LessThan, Repository } from "typeorm";
import * as winston from 'winston';
import { AggregateTask } from "@dto/aggregateTask.dto";

@Injectable()
export class AggregationTask implements OnApplicationShutdown {

  private winstonLogger:winston.Logger;

  constructor(
    @InjectRepository(Aggregation) private aggregationRepository: Repository<Aggregation>
    ) {
      this.winstonLogger = LoggerFactory('aggregation');
    }

  onApplicationShutdown(signal?: string) {
      this.winstonLogger.close();
  }

  //@Cron(CronExpression.EVERY_HOUR)
  async handleInterval() {
    const offset = 1 * 60 * 60 * 1000; // 1 hour
    const rawDataRetention = 48 * 60 * 60 * 1000; // 48 hours
    const now = new Date().toISOString();
    const aggregations = await this.aggregationRepository.findBy({
      time: LessThan(new Date(Date.now() - offset))
    });
    for (const aggregation of aggregations) {
        try {
            this.winstonLogger.log("info", `[${aggregation.table}] start`);

            const entity = getDataSource().entityMetadatas.find(ent => ent.tableName === aggregation.table + "_1m");
            if (entity) {
              const startTime = Date.now() - new Date(aggregation.time).getTime() > 12 * 60 * 60 * 1000 - offset // 1m compression limit
                ? new Date(Date.now() - 12 * 60 * 60 * 1000 + offset).toISOString()
                : new Date(aggregation.time).toISOString();
              await this.aggregationRepository.query(`CALL refresh_continuous_aggregate('${aggregation.table}_1m', '${startTime}', '${now}');`);
              this.winstonLogger.log("info", `[${aggregation.table}] [1m] aggregated ${startTime} - ${now}`);
            }

          let startTime = Date.now() - new Date(aggregation.time).getTime() > 36 * 60 * 60 * 1000 - offset // 5m compression limit
              ? new Date(Date.now() - 36 * 60 * 60 * 1000 + offset).toISOString()
              : new Date(aggregation.time).toISOString();
            await this.aggregationRepository.query(`CALL refresh_continuous_aggregate('${aggregation.table}_5m', '${startTime}', '${now}');`);
            this.winstonLogger.log("info", `[${aggregation.table}] [5m] aggregated ${startTime} - ${now}`);

            startTime = Date.now() - new Date(aggregation.time).getTime() > rawDataRetention - offset // raw data retention
              ? new Date(Date.now() - rawDataRetention + offset).toISOString()
              : new Date(aggregation.time).toISOString();
            await this.aggregationRepository.query(`CALL refresh_continuous_aggregate('${aggregation.table}_1h', '${startTime}', '${now}');`);
            this.winstonLogger.log("info", `[${aggregation.table}] [1h] aggregated ${startTime} - ${now}`);

            startTime = Date.now() - new Date(aggregation.time).getTime() > rawDataRetention - offset // raw data retention
              ? new Date(Date.now() - rawDataRetention + offset).toISOString()
              : new Date(aggregation.time).toISOString();
            await this.aggregationRepository.query(`CALL refresh_continuous_aggregate('${aggregation.table}_6h', '${startTime}', '${now}');`);
            this.winstonLogger.log("info", `[${aggregation.table}] [6h] aggregated ${startTime} - ${now}`);

            // INFO: tsdb job takes care of this interval
            // startTime = Date.now() - new Date(aggregation.time).getTime() > rawDataRetention - offset // raw data retention
            //   ? new Date(Date.now() - rawDataRetention + offset).toISOString()
            //   : new Date(aggregation.time).toISOString();
            // await this.aggregationRepository.query(`CALL refresh_continuous_aggregate('${aggregation.table}_1d', '${startTime}', '${now}');`);
            // this.winstonLogger.log("info", `[${aggregation.table}] [1d] aggregated ${startTime} - ${now}`);

            await this.aggregationRepository.delete({
              table: aggregation.table
            })
        } catch(e) {
            this.winstonLogger.log("error", `Error: ${e}`);
        }
    }
  }

  async handleCustomAggregation(payload: AggregateTask | AggregateTask[]) {
    const tasks = Array.isArray(payload) ? payload : [payload];
    console.log("Received custom aggregation tasks:", tasks);
    for (const task of tasks) {
      await this.refreshContinuousAggregate(task);
    }
  }

  private async refreshContinuousAggregate(task: AggregateTask) {
    console.log(`[${task.hwType}] [${task.subsystem}] [${task.views.join(', ')}] start`);
    const reportDate = new Date(task.reportTime);

    // Calculate time range for refresh (start of hour to end of hour)
    const startTime = new Date(reportDate);
    startTime.setMinutes(0, 0, 0);
    const endTime = new Date(startTime);
    endTime.setHours(endTime.getHours() + 1);

    // Format timestamps for PostgreSQL: YYYY-MM-DD HH:MM:SS (without T and Z)
    const startTimeStr = startTime.toISOString().replace('T', ' ').substring(0, 19);
    const endTimeStr = endTime.toISOString().replace('T', ' ').substring(0, 19);

    const sqlCommands: { [key: string]: string; } = {};

    for (const view of task.views) {
      const viewName = `metrics.metrics_${task.hwType}_${task.subsystem}_${view}`;
      sqlCommands[viewName] = `CALL refresh_continuous_aggregate('${viewName}', '${startTimeStr}', '${endTimeStr}');`;
    }
    const promiseSqls: { [view: string]: Promise<void>; } = {};
    for (const [viewName, sql] of Object.entries(sqlCommands)) {
      promiseSqls[viewName] = this.aggregationRepository.query(sql);
    }
    for (const [viewName, promise] of Object.entries(promiseSqls)) {
      try {
        await promise;
        console.log(`[${task.hwType}] [${task.subsystem}] [${viewName}] aggregated ${startTimeStr} - ${endTimeStr}`);
      } catch (e) {
        console.error(`Error aggregating [${task.hwType}] [${task.subsystem}] [${viewName}]: ${e}`);
      }
    }
  }

//   @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
//   //@Cron(CronExpression.EVERY_MINUTE)
//   async handleInterval() {
//     // linux VMs
//     const items = await this.objectItemsRepository.find({
//         where: {
//             subsystem: 'server',
//             hw_type: 'linux'
//         }
//     });

//     // last 24 hours
//     const offset = 60 * 60; // 1 hour
//     const startTimestamp = ((new Date().getTime() - (24 * 60 * 60 * 1000)) / 1000) - offset;
//     const endTimestamp = (new Date().getTime() / 1000) - offset;

//     const metrics = await (new MetricsWrapper(['cpu_util'], items.map(item => item.item_id))).getDataFromTable(startTimestamp, endTimestamp);
//     let aggregate:boolean = false;

//     for (const item of items) {
//         let nullValueCounter = 0;
//         const timeserie = metrics[item.item_id]['cpu_util'];
//         for (const timeseriePoint in timeserie) {
//             if (timeserie[timeseriePoint] === null) {
//                 nullValueCounter++;
//             }
//         }

//         if (nullValueCounter >= 20) {
//             aggregate = true;
//             break;
//         }
//     }

//     if (aggregate) {
//         this.winstonLogger.log("info", "[start] Linux VMs manual aggregation");
//         await this.refreshContinuousAggregate('linux', 'server', startTimestamp, null);
//         this.winstonLogger.log("info", "[end] Linux VMs manual aggregation");
//     }
//   }

//   async refreshContinuousAggregate(hwType: string, subsystem:string, startTimestamp: number, endTimestamp: number = null) {
//     const intervals = ['1m', '5m', '1h', '6h'];

//     for (const interval of intervals) {
//         try {
//             this.winstonLogger.log("info", `metrics.metrics_${hwType}_${subsystem}_${interval}`);
//             await this.objectItemsRepository.query(`CALL refresh_continuous_aggregate('metrics.metrics_${hwType}_${subsystem}_${interval}', '${new Date(startTimestamp * 1000).toISOString().split('T')[0]}', ${endTimestamp === null ? 'NULL' : "'" + new Date(endTimestamp * 1000).toISOString().split('T')[0] + "'"});`)
//         } catch(e) {
//             if (interval === '1m') {
//                 // some table doesnt have 1m data
//             } else {
//                 this.winstonLogger.log("error", e);
//             }
//         }
//     }
//   }
}