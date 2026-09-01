import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { ExporterValuesEnum, TOP_INTERVAL } from '@xormon/common/constants/exporter.constants';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { Top as TopEntity } from '@xormon/entity/top.entity';
import { Architecture } from '@xormon/service/architecture/Architecture';
import { BucketToOverride, Top } from '@xormon/service/menu/menu/Top';
import { ClassKey } from "@const/class.constants";;;
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { FindManyOptions, LessThan, Repository } from 'typeorm';
import { TaskMonitor } from './TaskMonitor';
import { TargetDestination } from '@xormon/entity/targetDestination.entity';
import { TargetDestinationHostcfg } from '@xormon/entity/targetDestinationHostcfg.entity';
import { DestinationSender } from './destinationSender';
import { PerformanceBuilder } from '@xormon/service/metrics/PerformanceBuilder';

@Injectable()
export class TopTask {

  private PAGE_LIMIT = 1000;

  constructor(
    @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
    @InjectRepository(TopEntity) private topRepository: Repository<TopEntity>,
    @InjectRepository(TargetDestination) private targetDestinationRepository: Repository<TargetDestination>,
    @InjectRepository(TargetDestinationHostcfg) private targetDestinationHcfgRepository: Repository<TargetDestinationHostcfg>
  ) { }

  //@Cron('0 10 0 * * *') // 10 minutes after midnight
  //@Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  //@Cron(CronExpression.EVERY_MINUTE)
  async top() {
    const taskMonitor = new TaskMonitor(this.top.name, 'TOP reload');

    await this.cleanupTop();

    const hwTypes = await Architecture.getHwTypes();
    for (const hwType of hwTypes) {
      const hwTypeDefinition = MetricsWrapper.getHwTypeDefinition(hwType.class as ClassKey, hwType.hw_type);
      if (!hwTypeDefinition || !hwTypeDefinition.subsystems) {
        continue;
      }
      for (const subsystem in hwTypeDefinition.subsystems) {
        const subsystemDefinition = hwTypeDefinition.subsystems[subsystem];
        if (subsystemDefinition.top || subsystemDefinition.advisor) {
          try {

            const options: FindManyOptions<ObjectItem> = {
              where: {
                hw_type: hwType.hw_type,
                subsystem: subsystem
              },
              order: {
                item_id: "DESC"
              }
            }

            const count = await this.objectItemsRepository.count(options);
            if (count === 0) {
              continue;
            }

            for (let skip = 0; skip < count; skip += this.PAGE_LIMIT) {
              const itemIds = (await this.objectItemsRepository.find({
                where: {
                  hw_type: hwType.hw_type,
                  subsystem: subsystem
                },
                select: ['item_id'],
                skip: skip,
                take: this.PAGE_LIMIT
              })).map(i => i.item_id);

              taskMonitor.log(`Processing [${skip + this.PAGE_LIMIT < count ? skip + this.PAGE_LIMIT : count} / ${count}] ${hwTypeDefinition.label ? hwTypeDefinition.label : hwType.hw_type} ${subsystemDefinition.label ? subsystemDefinition.label : subsystem} ${itemIds.length} items`);

              let topMetrics: Set<string> = new Set();
              let summedMetrics: { [metrics_name: string]: string[] } = {};
              if (subsystemDefinition.top) {
                for (const group in subsystemDefinition.top) {
                  for (const metric of subsystemDefinition.top[group]) {
                    topMetrics.add(metric);
                  }
                }
              }

              if (subsystemDefinition.advisor) {
                for (const metric of subsystemDefinition.advisor?.metrics || []) {
                  topMetrics.add(metric);
                }
                if (subsystemDefinition.advisor?.summedMetrics) {
                  summedMetrics = subsystemDefinition.advisor.summedMetrics;
                }

              }
              const perfBuilder = new PerformanceBuilder([...topMetrics], itemIds);
              if (Object.keys(summedMetrics).length > 0) {
                perfBuilder.setSummedMetrics(summedMetrics);
              }
              for (const interval of Top.intervals) {
                let top: TopEntity[] = [];
                const values = (await perfBuilder.aggregates((Date.now() / 1000) - interval.interval * 60, (Date.now() / 1000), [ExporterValuesEnum.avg, ExporterValuesEnum.max], BucketToOverride[interval.bucket])).getAvgMaxPerMetric();
                for (const item_id of itemIds) {
                  //skip item from desti
                  if (values[item_id]) {
                    for (const metric in values[item_id]) {
                      if (values[item_id][metric].avg !== undefined && values[item_id][metric].avg !== null &&
                        values[item_id][metric].max !== undefined && values[item_id][metric].max !== null) {
                        top.push({
                          item_id: item_id,
                          metric: metric,
                          interval: TOP_INTERVAL[interval.key],
                          avg: values[item_id][metric].avg,
                          max: values[item_id][metric].max,
                          updatedAt: new Date()
                        });
                      }
                    }
                  }
                  if (top.length >= 500) {
                    await this.topRepository.upsert(top, ['item_id', 'metric', 'interval']);
                    top = [];
                  }
                }
                await this.topRepository.upsert(top, ['item_id', 'metric', 'interval']);
              }
            }

          } catch (e) {
            console.error(`[TopReload] ${hwType.label} ${subsystem} error: ${e}`)
          }
        }
      }
    }

  }

  async cleanupTop() {
    await this.topRepository.delete({
      updatedAt: LessThan(new Date(Date.now() - (48 * 60 * 60 * 1000)))
    });
  }
}
