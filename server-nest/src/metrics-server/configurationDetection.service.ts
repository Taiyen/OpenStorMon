import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ItemProperty } from '@entity/itemProperty.entity';
import { ItemPropertyChange } from '@entity/itemPropertyChange.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { ConfigurationDetection, ConfigurationDetectionArchitecture } from '@xormon/service/configuration/ConfigurationDetection';
import { ITEM_CREATED } from '@dto/configurationChanges.dto';
import { Any, In, Repository } from 'typeorm';

@Injectable()
export class ConfigurationDetectionService {
  private readonly logger = new Logger(ConfigurationDetectionService.name);
  private detectionArchitecture: ConfigurationDetectionArchitecture = {};

  constructor(
    @InjectRepository(ObjectItem) private objectItemRepository: Repository<ObjectItem>,
    @InjectRepository(ItemProperty) private itemPropertiesRepository: Repository<ItemProperty>,
    @InjectRepository(ItemPropertyChange) private itemPropertyChangeRepository: Repository<ItemPropertyChange>
  ) {
    this.detectionArchitecture = ConfigurationDetection.getArchitecture();
  }

  async checkItemProperties(items: ItemProperty[], hwType: string, subsystem: string): Promise<void> {
    if (this.detectionArchitecture[hwType] && this.detectionArchitecture[hwType][subsystem] && this.detectionArchitecture[hwType][subsystem].length) {
      const propertiesToDetect = items.filter((item) => this.detectionArchitecture[hwType][subsystem].includes(item.property_name));
      if (propertiesToDetect.length) {
        const ids = [... new Set(propertiesToDetect.map((item) => item.item_id))];
        const itemPropertyChanges: ItemPropertyChange[] = [];
        const propertyMapping: { [itemId: string]: { [propertyName: string]: string } } = {};
        const oldProperties = await this.getItemProperties(
          ids,
          propertiesToDetect.map((item) => item.property_name)
        );
        for (const oldProperty of oldProperties) {
          if (!propertyMapping[oldProperty.item_id]) {
            propertyMapping[oldProperty.item_id] = {};
          }
          propertyMapping[oldProperty.item_id][oldProperty.property_name] = oldProperty.property_value;
        }

        let detectedIds: string[] = [];
        for (const propertyToDetect of propertiesToDetect) {

          if (propertyMapping[propertyToDetect.item_id] && !detectedIds.includes(propertyToDetect.item_id)) {
            detectedIds.push(propertyToDetect.item_id);
          }

          if (
            propertyMapping[propertyToDetect.item_id] &&
            propertyMapping[propertyToDetect.item_id][propertyToDetect.property_name] !== undefined &&
            propertyMapping[propertyToDetect.item_id][propertyToDetect.property_name] != propertyToDetect.property_value
          ) {
            // new value detected
            itemPropertyChanges.push({
                item_id: propertyToDetect.item_id,
                property_name: propertyToDetect.property_name,
                old_value: propertyMapping[propertyToDetect.item_id][propertyToDetect.property_name],
                new_value: propertyToDetect.property_value
            })
          }
        }

        const nonDetectedIds = ids.filter((id) => !detectedIds.includes(id));
        if (nonDetectedIds.length > 0) {
          const items = await this.objectItemRepository.findBy({
            item_id: In(nonDetectedIds)
          });
          for (const item of items) {
            if (new Date(item.createdAt).getTime() > new Date(Date.now() - 1000 * 60 * 60).getTime()) {
              itemPropertyChanges.push({
                item_id: item.item_id,
                property_name: ITEM_CREATED,
                old_value: '',
                new_value: ''
              });
            }
          }
        }

        // for (const id of ids) {
        //   if (!detectedIds.includes(id)) {
        //     // new item detected
        //     itemPropertyChanges.push({
        //       item_id: id,
        //       property_name: ITEM_CREATED,
        //       old_value: '',
        //       new_value: ''
        //     });
        //   }
        // }

        if (itemPropertyChanges.length >= 1) {
            this.itemPropertyChangeRepository.insert(itemPropertyChanges).catch((e) => {
              this.logger.error(`Error during saving item property changes [${hwType}/${subsystem}]: ${e?.detail || e?.message || e}`);
            });
        }
      }
    }
  }

  async getItemProperties(itemIds: string[], properties: string[]): Promise<ItemProperty[]> {
    return await this.itemPropertiesRepository.findBy({
      item_id: Any(itemIds),
      property_name: Any(properties),
    });
  }
}
