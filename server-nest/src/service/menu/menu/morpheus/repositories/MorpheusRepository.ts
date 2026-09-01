import { Repository } from 'typeorm';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { getDataSource } from '@xormon/config/dataSource';

const HWTYPE = HwTypeKey.MORPHEUS;

export class MorpheusRepository {
  protected objectItemsRepository: Repository<ObjectItem>;
  protected itemPropertiesRepository: Repository<ItemProperty>;

  constructor(objectItemsRepository?: Repository<ObjectItem>) {
    this.objectItemsRepository = objectItemsRepository || getDataSource().getRepository(ObjectItem);
    this.itemPropertiesRepository = getDataSource().getRepository(ItemProperty);
  }

  async findByParentId(parentId: string): Promise<ObjectItem[]> {
    const parent = await this.objectItemsRepository.findOneBy({
      item_id: parentId,
      hw_type: HWTYPE,
    });
    if (!parent) {
      return [];
    }
    return this.objectItemsRepository.find({
      where: { hw_type: HWTYPE, parents: { parent: parentId } },
      relations: { parents: true },
    });
  }

  async findBySubsystem(subsystem: string, parentId?: string): Promise<ObjectItem[]> {
    const where: Record<string, unknown> = { hw_type: HWTYPE, subsystem };
    if (parentId) {
      where.parents = { parent: parentId };
    }
    return this.objectItemsRepository.find({
      where: where as never,
      relations: { parents: true },
    });
  }

  async getItemWithProperties(itemId: string): Promise<Record<string, string>> {
    const props = await this.itemPropertiesRepository.find({ where: { item_id: itemId } });
    const result: Record<string, string> = {};
    for (const p of props) {
      result[p.property_name] = p.property_value;
    }
    return result;
  }
}
