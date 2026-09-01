import { In, Repository } from 'typeorm';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { IVeeamRepository } from './IVeeamRepository';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';

const HWTYPE = HwTypeKey.VEEAM;

/**
 * Base repository for Veeam repositories
 */
export class VeeamRepository implements IVeeamRepository {
  protected objectItemsRepository: Repository<ObjectItem>;
  protected itemPropertiesRepository: Repository<ItemProperty>;

  /**
   * Creates a new instance of VeeamRepository
   * @param objectItemsRepository Optional repository for object items
   */
  constructor(objectItemsRepository?: Repository<ObjectItem>) {
    this.objectItemsRepository = objectItemsRepository || getDataSource().getRepository(ObjectItem);
    this.itemPropertiesRepository = getDataSource().getRepository(ItemProperty);
  }

  /**
   * Finds items by parent ID
   * @param parentId Parent ID to search for
   * @returns Promise with found items
   */
  async findByParentId(parentId: string): Promise<ObjectItem[]> {
    // console.log(`Finding items by parent ID: ${parentId}`);

    // First check if parent exists
    const parent = await this.objectItemsRepository.findOneBy({
      item_id: parentId,
      hw_type: HWTYPE
    });

    if (!parent) {
      // console.log(`Parent item with ID ${parentId} not found`);
      return [];
    }

    // console.log(`Parent item found: ${parent.label || parent.item_id}`);

    const items = await this.objectItemsRepository.find({
      where: {
        hw_type: HWTYPE,
        parents: {
          parent: parentId
        }
      },
      relations: {
        parents: true
      }
    });

    // console.log(`Found ${items.length} items for parent ${parentId}`);
    return items;
  }

  /**
   * Finds an item by ID
   * @param id Item ID to find
   * @returns Promise with found item or null
   */
  async findById(id: string): Promise<ObjectItem | null> {
    // console.log(`Finding item by ID: ${id}`);
    const item = await this.objectItemsRepository.findOneBy({
      item_id: id,
      hw_type: HWTYPE
    });

    if (item) {
      // console.log(`Found item: ${item.label || item.item_id}`);
    } else {
      // console.log(`Item with ID ${id} not found`);
    }

    return item;
  }

  /**
   * Finds items by subsystem and parent ID
   * @param subsystem Subsystem to search in
   * @param parentId Parent ID
   * @returns Promise with found items
   */
  async findBySubsystem(subsystem: string, parentId: string): Promise<ObjectItem[]> {
    // console.log(`Finding items by subsystem ${subsystem} and parent ID: ${parentId}`);

    const items = await this.objectItemsRepository.find({
      where: {
        hw_type: HWTYPE,
        subsystem,
        parents: {
          parent: parentId
        }
      }
    });

    // console.log(`Found ${items.length} items for subsystem ${subsystem} and parent ${parentId}`);
    return items;
  }

  /**
   * Finds items by multiple subsystems and parent ID
   * @param subsystems Array of subsystems to search in
   * @param parentId Parent ID
   * @returns Promise with found items
   */
  async findBySubsystems(subsystems: string[], parentId: string): Promise<ObjectItem[]> {
    // console.log(`Finding items by subsystems ${subsystems.join(', ')} and parent ID: ${parentId}`);

    const items = await this.objectItemsRepository.find({
      where: {
        hw_type: HWTYPE,
        subsystem: In(subsystems),
        parents: {
          parent: parentId
        }
      }
    });

    // console.log(`Found ${items.length} items for subsystems ${subsystems.join(', ')} and parent ${parentId}`);
    return items;
  }
}