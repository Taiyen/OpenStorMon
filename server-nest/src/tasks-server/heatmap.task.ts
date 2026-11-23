import { Injectable } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { InjectRepository } from "@nestjs/typeorm";
import { Heatmap as HeatmapEntity } from '@entity/heatmap.entity';
import { HeatmapTier } from "@entity/heatmapTier.entity";
import { HeatmapTierItem } from "@entity/heatmapTierItem.entity";
import { ItemProperty } from "@entity/itemProperty.entity";
import { ObjectItem } from "@entity/objectItem.entity";
import { Cloud, Container, Storage, Virtualization } from '@xormon/service/metrics/Classes';
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { FindManyOptions, In, Like, Not, Repository } from "typeorm";

import { HeatmapTierInterval } from "@common/elements/heatmapTier.elements";
import { ItemRelation } from "@entity/itemRelation.entity";
import { Heatmap } from '@xormon/service/menu/menu/Heatmap';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { Color } from '@const/color.constants';

import { TaskMonitor } from "./TaskMonitor";
import { TargetDestination } from "@entity/targetDestination.entity";
import { TargetDestinationHostcfg } from "@entity/targetDestinationHostcfg.entity";
import { DestinationSender } from "./destinationSender";

const defaultIntervals:{[type:string]: HeatmapTierInterval[]} = {
  read: [
    { limit: 2, color: Color.taskServer.heatmap.read.limit_2 },
    { limit: 2.4, color: Color.taskServer.heatmap.read.limit_2_4 },
    { limit: 2.8, color: Color.taskServer.heatmap.read.limit_2_8 },
    { limit: 3.2, color: Color.taskServer.heatmap.read.limit_3_2 },
    { limit: 3.6, color: Color.taskServer.heatmap.read.limit_3_6 },
    { limit: 4, color: Color.taskServer.heatmap.read.limit_4 },
    { limit: 4.6, color: Color.taskServer.heatmap.read.limit_4_6 },
    { limit: 5, color: Color.taskServer.heatmap.read.limit_5 },
    { limit: 5.4, color: Color.taskServer.heatmap.read.limit_5_4 },
    { limit: 5.8, color: Color.taskServer.heatmap.read.limit_5_8 }
  ],
  write: [
    { limit: 2, color: Color.taskServer.heatmap.write.limit_2 },
    { limit: 2.4, color: Color.taskServer.heatmap.write.limit_2_4 },
    { limit: 2.8, color: Color.taskServer.heatmap.write.limit_2_8 },
    { limit: 3.2, color: Color.taskServer.heatmap.write.limit_3_2 },
    { limit: 3.6, color: Color.taskServer.heatmap.write.limit_3_6 },
    { limit: 4, color: Color.taskServer.heatmap.write.limit_4 },
    { limit: 4.6, color: Color.taskServer.heatmap.write.limit_4_6 },
    { limit: 5, color: Color.taskServer.heatmap.write.limit_5 },
    { limit: 5.4, color: Color.taskServer.heatmap.write.limit_5_4 },
    { limit: 5.8, color: Color.taskServer.heatmap.write.limit_5_8 }
  ]
}
interface HeatmapItem {
    item_id: string;
    label: string;
    device: string;
    metric: string;
    subsystem: string;
    value: number;
    updatedAt?: Date;
  }

  interface ItemWithParent {
    item_id: string;
    label: string;
    parent: string;
  }

  interface Label {
    [item_id: string]: {
      label: string;
      parent: string;
    };
  }

  type Interval = { limit: number, color: string }[];

  @Injectable()
  export class HeatmapTask {

    private PAGE_LIMIT = 500;

    private excludeItemsWhere: { [hw_type: string]: { [subsystem: string]: FindManyOptions<ObjectItem>["where"] } } = {
      [HwTypeKey.AWS]: {
        'ec2': {
          properties: {
            property_name: Like('State'),
            property_value: Like('running')
          }
        }
      }
    }

    constructor(
      @InjectRepository(HeatmapEntity) private heatmapRepository: Repository<HeatmapEntity>,
      @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
      @InjectRepository(ItemProperty) private itemPropertiesRepository: Repository<ItemProperty>,
      @InjectRepository(HeatmapTier) private heatmapTierRepository: Repository<HeatmapTier>,
      @InjectRepository(HeatmapTierItem) private heatmapTierItemRepository: Repository<HeatmapTierItem>,
      @InjectRepository(ItemRelation) private itemRelationRepository: Repository<ItemRelation>,
      @InjectRepository(TargetDestination) private targetDestinationRepository: Repository<TargetDestination>,
      @InjectRepository(TargetDestinationHostcfg) private targetDestinationHcfgRepository: Repository<TargetDestinationHostcfg>
    ) { }


    private async createHeatmapTier() {

      await this.heatmapTierRepository.save([{ label: 'tier1', limit_pool: 100, limit_volume: 25, read_intervals: defaultIntervals.read, write_intervals: defaultIntervals.write }]);
      const pools = await this.objectItemsRepository.findBy({ subsystem: 'pool' });
      const tier1 = (await this.heatmapTierRepository.findOneBy({ label: 'tier1' })).heatmap_tier_id;

      let heatmapTierItems: HeatmapTierItem[] = tier1
        ? pools.map((pool) => {
            return { heatmap_tier_id: tier1, item_id: pool.item_id }
          })
        : [];

      if (heatmapTierItems && heatmapTierItems.length > 0) await this.heatmapTierItemRepository.save(heatmapTierItems);


    }


    //@Cron(CronExpression.EVERY_HOUR)
    //@Cron(CronExpression.EVERY_MINUTE)
    async reloadHeatmap() {
      const taskMonitor = new TaskMonitor(this.reloadHeatmap.name, 'Storage heatmap reload');
      const now = new Date();

      // 1. check Tiers != 0
      const tiers = await this.heatmapTierRepository.find();
      if (!tiers || tiers.length === 0) {
        await this.createHeatmapTier();

      } else {
        const tieredItemIds = (await this.heatmapTierItemRepository.find())
          .map(heatmapTierItem => heatmapTierItem.item_id);

        const pools = await this.objectItemsRepository.find({
          where: {
            subsystem: 'pool',
            item_id: Not(In(tieredItemIds))
          }
        })
        const tier1 = await this.heatmapTierRepository.findOneBy({ label: 'tier1' });

        let heatmapTierItems: HeatmapTierItem[] = [];

        if (tier1) {
          heatmapTierItems = pools.map((pool) => {
            return { heatmap_tier_id: tier1.heatmap_tier_id, item_id: pool.item_id }
          })
        }
        if (heatmapTierItems) {
          await this.heatmapTierItemRepository.save(heatmapTierItems);
        }
      }
      // 1. select všechny VOLUME a POOL z ObjectItems
      // 2. vypočítat hodinový průměr pro metriky:

      // POOLS
      //const pools = await this.objectItemsRepository.find({ subsystem: 'POOL' });
      const subsystems: string[] = ['pool','volume'];
      const metrics: string[] = ['read_io', 'write_io', 'io_rate', 'resp_t_r', 'resp_t_w', 'resp_t'];

      for(const subsystem of subsystems){
        let heatmapItems:ObjectItem[] = await this.objectItemsRepository.find({
          where: {
            subsystem: subsystem,
            parents:{
              _parent:{
                subsystem: 'device',
              }
            }
          },
          relations : {
            parents: {
              _parent: true
            },
          }
        });

        const count = heatmapItems.length;
        taskMonitor.log(`Found ${count} ${subsystem}s`);

        let repetitions = Math.ceil((count / this.PAGE_LIMIT));
        taskMonitor.log(`Processing [${repetitions}]`);

        for (let index = 1; index <= repetitions; index++) {
          let bundle = this.getBundle(heatmapItems, index-1, this.PAGE_LIMIT);
          taskMonitor.log(`Processing [${bundle.length + ((index-1)*this.PAGE_LIMIT) } / ${count}]`);

          const values = await (new MetricsWrapper(metrics, bundle.map(item => item.item_id))).getLastHourValueFromTable();
          for (const metric of metrics) {
            taskMonitor.log(`Processing ${metric}`);

            let data: HeatmapItem[] = [];

            for (const item of bundle) {
              if (values[item.item_id] !== undefined && values[item.item_id][metric] !== undefined && values[item.item_id][metric] !== null) {
                let count_decimals = metric.match(/io/g) ? 0 : 2;
                data.push({
                  item_id: item.item_id,
                  metric: metric,
                  value: this.roundTo(values[item.item_id][metric], count_decimals),
                  device: item.parents[0]._parent.label,
                  label: item.label,
                  subsystem: subsystem,
                  updatedAt: now
                });
              }
            }
            try {
              await this.heatmapRepository.upsert(data, ['item_id', 'metric']);
            } catch (error) {
              console.error(`[ReloadHeatmap] [${metric}] error: ${error}`);
            }
          }
        }
        //console.log(elements);
        //let pools_uids_type1 = ['b7f47bf17c'];
        //let pools_uids_type1: string[] = [ 'aaa'];
        //let pools_uids_type1: string[] = [];

        //const item_ids = pools.filter(pool => (pool.hw_type == "ESERIES" || pool.hw_type == "ISILON" )).map(pool => pool.item_id)

        //console.log(elements);
        //console.log(item_ids);
        //const item_ids = pools.map(pool => {
        //  if (pool.hw_type == 'ESERIES'){
        //    return pool.item_id;
        //  }
        //}) //.filter(notUndefined => notUndefined !== undefined);
        //console.log(JSON.stringify(pools));
        //console.log(labels);
        //console.log(item_ids);

        //for (const pool of pools){
        //  if (pool.hw_type == 'ESERIES'){
        //   //console.log(pool.hw_type);
        //    pools_uids_type1.push(pool.item_id);
        //  }
        //}
        //console.log(JSON.stringify(pools_uids_type1));

        //console.log(item_ids);
        //console.log(pool_read_io);
        //console.log(pool_write_io);
        //console.log(pool_io_rate);
        //console.log(data);
      }
      //console.log(JSON.stringify(pools_uids_type1));
      //let pool_resp_t_r : Promise<MetricSimpleItem> | null;
      //console.log(new Date());
      //console.log(data);

      //console.log(averaged2);
      //const poolIds = pools.map((item) => item.item_id);
      //console.log(JSON.stringify(poolIds));
      //
      // const averaged = await new Metric(<METRIC_NAME>, <ARRAY_OF_UUIDS>).getAverage(60); // 60 -> 60 minut
      // tady si udělej console.log(averaged) ať vidíš co z toho leze
      //
      // výsledky potom ulož do heatmapRepository:
      //
      // const saved = await this.heatmapRepository.save([{item_id: string, metric: string, value: number}, {item_id: string, metric: string, value: number}...])
      //
      // jak budeš mít tento základ, vrhneme se na ty tiery

      //const heatmap_volume = await new HeatmapStorage().heatmapGlobalBox("VOLUME");
      //console.log(JSON.stringify(heatmap_volume));
      //const heatmap_pool = await new HeatmapStorage().heatmapGlobalBox("POOL");
      //console.log(JSON.stringify(heatmap_pool));

    }

    //@Cron(CronExpression.EVERY_HOUR)
    async reloadStorCapacityHeatmap() {
      const taskMonitor = new TaskMonitor(this.reloadStorCapacityHeatmap.name, 'Storage capacity reload');
      const now = new Date();

      const storage = Storage.technology;
      const destination = await this.targetDestinationRepository.findOneBy({})
      const proxySender = destination ? new DestinationSender(this.targetDestinationRepository,this.targetDestinationHcfgRepository, "heatmap") : null;
      if(proxySender){
          await proxySender.init();
      }
      for (const hwType in storage) {
        try {
          let subsystem: string;
          if (storage[hwType].subsystems && storage[hwType].subsystems['pool']) {
            subsystem = 'pool';
          } else if (hwType === HwTypeKey.STORAGEGRID) {
            subsystem = 'site';
          }

          if (subsystem !== undefined) {
            taskMonitor.log(`Processing ${storage[hwType].label ? storage[hwType].label : hwType}`)
            const heatmap = new Heatmap(hwType, subsystem, true);
            heatmap.addMetric({
              label: 'capacity_used_proc',
              metricUsed: 'capacity_used',
              metricTotal: 'capacity_total',
            })
            let heatmapToSave:Partial<HeatmapEntity>[] = [];
            const heatmapData = await heatmap.getData(proxySender ? true : false);
            for (const heatmapMetric of heatmapData) {
              for (const metricItem of heatmapMetric['items']) {
                heatmapToSave.push({
                  item_id: metricItem.item_id,
                  metric: heatmapMetric.metric,
                  value: metricItem.percent,
                  updatedAt: now
                })
                if(proxySender){
                    await proxySender.addItems(metricItem, heatmapToSave.at(-1));
                }
              }
            }
            await this.heatmapRepository.upsert(heatmapToSave, ['item_id', 'metric']);
            if(proxySender){
                proxySender.sendBatch();
            }
            //await this.heatmapRepository.save(heatmapToSave);
          }
        } catch(e) {
          taskMonitor.log(`Error: ${e}`)
        }
      }

    }

    //@Cron(CronExpression.EVERY_HOUR)
    async reloadComputedHeatmap() {
      const taskMonitor = new TaskMonitor(this.reloadComputedHeatmap.name, 'Virtualization & Container & Cloud heatmap reload');
      const now = new Date();

      for (const _class of [Virtualization, Container, Cloud]) {
        const technologies = _class.technology;
        for (const hwType in technologies) {
          for (const subsystem in technologies[hwType].subsystems) {
            if (technologies[hwType].subsystems[subsystem].heatmap) {
              try {
                taskMonitor.log(`Processing ${technologies[hwType].label ? technologies[hwType].label : hwType} ${technologies[hwType].subsystems[subsystem].label ? technologies[hwType].subsystems[subsystem].label : subsystem}`);
                const heatmap = new Heatmap(hwType, subsystem, true);
                const heatmapMetrics = technologies[hwType].subsystems[subsystem].heatmap;

                for (const heatmapMetric of heatmapMetrics) {
                  if (heatmapMetric.percent !== undefined) {
                    heatmap.addMetric({
                      label: heatmapMetric.key,
                      metric: heatmapMetric.percent
                    })
                  } else if (heatmapMetric.used !== undefined && heatmapMetric.total !== undefined) {
                    heatmap.addMetric({
                      label: heatmapMetric.key,
                      metricUsed: heatmapMetric.used,
                      metricTotal: heatmapMetric.total,
                    })
                  } else if (heatmapMetric.free !== undefined && heatmapMetric.total !== undefined) {
                    heatmap.addMetric({
                      label: heatmapMetric.key,
                      metricFree: heatmapMetric.free,
                      metricTotal: heatmapMetric.total,
                    })
                  }
                }
                const findWhere: FindManyOptions<ObjectItem> = {
                  where: {
                    hw_type: hwType,
                    subsystem: subsystem
                  }
                };

                if (this.excludeItemsWhere[hwType] && this.excludeItemsWhere[hwType][subsystem]) {
                  findWhere.where = {
                    ...findWhere.where,
                    ...this.excludeItemsWhere[hwType][subsystem]
                  }
                }

                const count = await this.objectItemsRepository.countBy(findWhere.where);
                for (let i = 0; i < count; i += this.PAGE_LIMIT) {
                  taskMonitor.log(`Processing [${i + this.PAGE_LIMIT < count ? i + this.PAGE_LIMIT : count} / ${count}] ${technologies[hwType].label ? technologies[hwType].label : hwType} ${technologies[hwType].subsystems[subsystem].label ? technologies[hwType].subsystems[subsystem].label : subsystem}`);
                  const items = await this.objectItemsRepository.find({
                    where: findWhere.where,
                    skip: i,
                    take: this.PAGE_LIMIT,
                  });
                  const heatmapData = await heatmap.getDataByItems(items, now);
                  await this.heatmapRepository.upsert(heatmapData, ['item_id', 'metric']);
                  //await this.heatmapRepository.save(heatmapToSave);
                }
              } catch (e) {
                taskMonitor.log(`Error: ${e}`)
              }
            }
          }
        }
      }

    }

    //@Cron(CronExpression.EVERY_HOUR)
    async reloadSanHetmap() {
      const taskMonitor = new TaskMonitor(this.reloadSanHetmap.name, 'SAN heatmap reload');
      const now = new Date();

      const destination = await this.targetDestinationRepository.findOneBy({})
      const proxySender = destination ? new DestinationSender(this.targetDestinationRepository,this.targetDestinationHcfgRepository, "heatmap") : null;
      if(proxySender){
          await proxySender.init();
      }

      const options:FindManyOptions<ObjectItem> = {
        relations: {
          hw_type_entity: true,
          hostcfg_relations: proxySender ? {
            _hostcfg: {
              destinations: {
                _target_destination: true
              }
            }
          } : undefined
        },
        where: {
          hw_type_entity: {
            class: 'san'
          },
          subsystem: 'sanport'
        }
      };

      const count = await this.objectItemsRepository.count(options);

      taskMonitor.log(`Found ${count} ports`);

      for (let skip = 0; skip < count; skip += this.PAGE_LIMIT) {

        taskMonitor.log(`Processing [${skip + this.PAGE_LIMIT < count ? skip + this.PAGE_LIMIT : count} / ${count}]`);

        const ports = await this.objectItemsRepository.find({
            ...options,
            take: this.PAGE_LIMIT,
            skip: skip
        })

        const itemIds = ports.map(item => item.item_id);

        const metrics = await (new MetricsWrapper(['utilization_in', 'utilization_out'], itemIds)).getLastHourValueFromTable();

        let heatmapToSave:Partial<HeatmapEntity>[] = [];
        for (const item of ports) {
            if (metrics[item.item_id]) {
                if (metrics[item.item_id]['utilization_in'] !== undefined) {
                    heatmapToSave.push({
                      item_id: item.item_id,
                      metric: 'data_in_util',
                      value: metrics[item.item_id]['utilization_in'],
                      updatedAt: now
                    })
                    if(proxySender){
                        proxySender.addItems(item, heatmapToSave.at(-1));
                    }
                }
                if (metrics[item.item_id]['utilization_out'] !== undefined) {
                    heatmapToSave.push({
                      item_id: item.item_id,
                      metric: 'data_out_util',
                      value: metrics[item.item_id]['utilization_out'],
                      updatedAt: now
                    })
                    if(proxySender){
                        proxySender.addItems(item, heatmapToSave.at(-1));
                    }
                }
            }
        }
        try {
            await this.heatmapRepository.upsert(heatmapToSave, ['item_id', 'metric']);
            if(proxySender){
                proxySender.sendBatch();
            }
            //await this.heatmapRepository.save(heatmapToSave);
        } catch (e) {
            taskMonitor.log(`Error: ${e}`)
        }
      }

    }

    //@Cron(CronExpression.EVERY_HOUR)
    async reloadLanHetmap() {
      const taskMonitor = new TaskMonitor(this.reloadLanHetmap.name, 'LAN heatmap reload');
      const now = new Date();

      const destination = await this.targetDestinationRepository.findOneBy({})
      const proxySender = destination ? new DestinationSender(this.targetDestinationRepository,this.targetDestinationHcfgRepository, "heatmap") : null;
      if(proxySender){
          await proxySender.init();
      }

      const options:FindManyOptions<ObjectItem> = {
        relations: {
          hw_type_entity: true,
          hostcfg_relations: proxySender ? {
            _hostcfg: {
              destinations: {
                _target_destination: true
              }
            }
          } : undefined
        },
        where: {
          hw_type_entity: {
            class: 'lan'
          },
          subsystem: 'physical',
        }
      };

      const count = await this.objectItemsRepository.count(options);

      taskMonitor.log(`Found ${count} LAN physical ports`);

      for (let skip = 0; skip < count; skip += this.PAGE_LIMIT) {

        taskMonitor.log(`Processing [${skip + this.PAGE_LIMIT < count ? skip + this.PAGE_LIMIT : count} / ${count}]`);

        const ports = await this.objectItemsRepository.find({
            ...options,
            take: this.PAGE_LIMIT,
            skip: skip
        })

        const itemIds = ports.map(item => item.item_id);

        const metrics = await (new MetricsWrapper(['utilization_in', 'utilization_out'], itemIds)).getLastHourValueFromTable();

        let heatmapToSave:Partial<HeatmapEntity>[] = [];
        for (const item of ports) {
            if (metrics[item.item_id]) {
                if (metrics[item.item_id]['utilization_in'] !== undefined) {
                    heatmapToSave.push({
                      item_id: item.item_id,
                      metric: 'data_in_util',
                      value: metrics[item.item_id]['utilization_in'],
                      updatedAt: now
                    })
                    if(proxySender){
                        proxySender.addItems(item, heatmapToSave.at(-1));
                    }
                }
                if (metrics[item.item_id]['utilization_out'] !== undefined) {
                    heatmapToSave.push({
                      item_id: item.item_id,
                      metric: 'data_out_util',
                      value: metrics[item.item_id]['utilization_out'],
                      updatedAt: now
                    })
                    if(proxySender){
                        proxySender.addItems(item, heatmapToSave.at(-1));
                    }
                }
            }
        }
        try {
            await this.heatmapRepository.upsert(heatmapToSave, ['item_id', 'metric']);
            if(proxySender){
                proxySender.sendBatch();
            }
            //await this.heatmapRepository.save(heatmapToSave);
        } catch (e) {
            taskMonitor.log(`Error: ${e}`)
        }
      }

    }

    public roundTo = function (num: number, places: number) {
    const factor = 10 ** places;
    return Math.round(num * factor) / factor;
    };

    getBundle(items: ObjectItem[], index: number, multiplier: number): ObjectItem[]{
      let start = index*multiplier
      let end   = (index+1)*multiplier;

      let bundle = items.slice(start, end < items.length ? end : items.length);

      return bundle;
    }
}