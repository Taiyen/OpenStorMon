import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { TierBase } from '@xormon/common/heatmap.dto';
import { HeatmapTier } from '@xormon/entity/heatmapTier.entity';
import { HeatmapTierItem } from '@xormon/entity/heatmapTierItem.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { In, Repository } from 'typeorm';
import { ClassKey } from "@const/class.constants";;;

@Injectable()
export class HeatmapService {
  constructor(
    @InjectRepository(HeatmapTierItem) private heatmapTierItemRepository: Repository<HeatmapTierItem>,
    @InjectRepository(HeatmapTier) private heatmapTierRepository: Repository<HeatmapTier>,
    @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
    @InjectRepository(ItemRelation) private itemRelationsRepository: Repository<ItemRelation>
  ) { }

  async getHeatmapTierItems() {
    return await this.heatmapTierItemRepository.find({ relations: ['_item', '_heatmap_tier'] });
  }

  async saveHeatmapTierItems(heatmapTierItems: HeatmapTierItem[]) {
    return await this.heatmapTierItemRepository.save(heatmapTierItems);
  }

  async deleteHeatmapTierItemsByIds(itemIds: string[]) {
    return await this.heatmapTierItemRepository.delete({item_id: In(itemIds)});
  }

  async getHeatmapTiers() {
    return await this.heatmapTierRepository.find();
  }

  async getHeatmapTier(heatmap_tier_id: string) {
    return await this.heatmapTierRepository.findOneBy({heatmap_tier_id:heatmap_tier_id});
  }

  async saveHeatmapTier(heatmapTier: TierBase | HeatmapTier) {
    heatmapTier.read_intervals.sort((a,b) => a.limit - b.limit);
    heatmapTier.write_intervals.sort((a,b) => a.limit - b.limit);
    return await this.heatmapTierRepository.save(heatmapTier);
  }

  async deleteHeatmapTier(heatmap_tier_id: string) {
    return await this.heatmapTierRepository.delete(heatmap_tier_id);
  }

  async getDevice(item_id: string) {
    const itemIds = (await this.itemRelationsRepository.findBy({ child: item_id })).map((item) => item.parent);
    return await this.objectItemsRepository.findOne({ where: { item_id: In(itemIds), subsystem: 'DEVICE' } });
  }

  async getDevices() : Promise<ObjectItem[]> {
    return await this.objectItemsRepository.find({
      relations: {
        hw_type_entity: true,
        children: {
          _child: {
            heatmap_tier_item: true
          }
        }
      },
      where: {
        hw_type_entity: {
          class: ClassKey.STORAGE
        },
        subsystem: 'device',
      }
    })
  }

  async getMapping() {
    let mapping = {};
    const elements = await this.objectItemsRepository.query(
      `select object_items.item_id, object_items.label, oi.label as parent, oi.item_id as parent_id from object_items right join item_relations on item_relations.child = object_items.item_id right join object_items oi on item_relations.parent = oi.item_id where object_items.subsystem = 'pool' and oi.subsystem = 'device';`
    );
    for (const element of elements) {
      mapping[element.item_id] = {
        parent_label: element.parent,
        parent_id: element.parent_id,
      };
    }
    return mapping;
  }
}
