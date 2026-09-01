import { HttpStatus, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Alias } from '@xormon/common/alias.dto';
import { Item } from "@xormon/common/architecture.dto";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { XormonException } from "@xormon/exception/xormon.exception";
import { In, Repository } from "typeorm";
import { ACLTreeCache } from '@xormon/entity/aclTreeCache.entity';
import { ObjectItemToArchItem, addRootParent } from "../metrics/Definitions";
import { LoggerFactory } from "../log/WinstonLogger";
import { AuditEvent, auditEventId } from '@xormon/entity/auditEvent.entity';
import { Audit } from '@xormon/service/configuration/Audit';

@Injectable()
export class AliasService {
  constructor(
    @InjectRepository(ObjectItem) private objectItemRepository: Repository<ObjectItem>,
  ) { }

  async getItemsWithAlias(item_ids?: string[]): Promise<Array<Item & { alias: string }>> {
    let items: Array<Item & { alias: string }> = [];

    // only query builder returns original label
    let mappedOriginalLabel: { [itemId: string]: string } = {};
    const itemsWithOriginalLabels = item_ids && item_ids.length
      ? await this.objectItemRepository.createQueryBuilder("oi")
        .select('oi.label as label, oi.item_id, oi.subsystem, oi.hw_type, oi.alias')
        .where('oi.alias is not null')
        .andWhere('oi.item_id IN (:...item_ids)', { item_ids })
        .getRawMany()
      : await this.objectItemRepository.createQueryBuilder("oi")
        .select('oi.label as label, oi.item_id, oi.subsystem, oi.hw_type, oi.alias')
        .where('oi.alias is not null')
        .getRawMany()

    for (const itemsWithOriginalLabel of itemsWithOriginalLabels) {
      mappedOriginalLabel[itemsWithOriginalLabel.item_id] = itemsWithOriginalLabel.label;
    }

    const itemsWithRelations = await this.objectItemRepository.find({
      where: {
        item_id: In(itemsWithOriginalLabels.map(item => item.item_id))
      }, relations: {
        parents: {
          _parent: true
        }
      }
    });

    for (const itemsWithRelation of itemsWithRelations) {
      itemsWithRelation.label = mappedOriginalLabel[itemsWithRelation.item_id];
    }

    // object item to arch item
    items = addRootParent(itemsWithRelations.map(item => {
      return {
        item_id: item.item_id,
        label: item.label,
        subsystem: item.subsystem,
        hw_type: item.hw_type,
        alias: item.alias,
        parents: ObjectItemToArchItem(item.parents.map(parent => parent._parent))
      }
    }))

    // need only root parent
    items.forEach(item => {
      item.parents = undefined;
    });

    return items;
  }

  async getAliasByObjectItemId(itemId: string) {
    return await this.objectItemRepository.findOne({
      where: {
        item_id: itemId
      },
      select: {
        alias: true
      }
    })
  }

  async getAliasesByObjectItemIds(itemIds: string[]) {
    return await this.objectItemRepository.find({
      where: {
        item_id: In(itemIds)
      },
      select: {
        alias: true,
        item_id: true
      }
    })
  }

  async saveAliases(aliases: Alias[]): Promise<void> {
    const items = await this.objectItemRepository.findBy({ item_id: In(aliases.map(item => item.item_id)) });
    if (items.length !== aliases.length) {
      let itemIds = items.map(i => i.item_id);
      let notFound: Alias[] = [];
      const logger = LoggerFactory('alias-import');
      for (const alias of aliases) {
        if (!itemIds.includes(alias.item_id)) {
          notFound.push(alias);
        }
      }
      logger.error("Error during import - id not found");
      for (const alias of notFound) {
        logger.error(`ID: ${alias.item_id}, Alias: ${alias.alias}`);
      }
      throw new XormonException("An error occurred. Find the output in the logs.", HttpStatus.BAD_REQUEST);
    }
    items.forEach(item => {
      item.alias = aliases.find(alias => alias.item_id === item.item_id).alias;
    })
    await this.objectItemRepository.save(items);
    await ACLTreeCache.invalidateForItems(aliases.map(a => a.item_id));
  }

  async deleteAlias(itemId: string): Promise<boolean> {
    const item = await this.objectItemRepository.findOneBy({ item_id: itemId });
    if (!item) {
      throw new XormonException("Item not found", HttpStatus.NOT_FOUND)
    }
    item.alias = null;
    const result = (await this.objectItemRepository.save(item)).alias === null;
    await ACLTreeCache.invalidateForItems([itemId]);
    return result;
  }

  async deleteAliases(): Promise<boolean> {
    const deleted = (await this.objectItemRepository.createQueryBuilder().update(ObjectItem).set({ alias: null }).execute());
    await ACLTreeCache.invalidateAll();
    return true;
  }

  async deleteMultipleAliases(itemIds: string[], request, user, aliasesToDelete): Promise<number> {

    const results = await this.objectItemRepository
      .createQueryBuilder()
      .update(ObjectItem)
      .set({ alias: null })
      .where('item_id IN (:...itemIds)', { itemIds })
      .andWhere('alias IS NOT NULL')
      .execute();

    await ACLTreeCache.invalidateForItems(itemIds);

    for (const objectItem of aliasesToDelete) {
        if (objectItem.alias) {
           Audit.log(request, auditEventId.ALIAS_DELETE, objectItem.alias, user.user_id);
        }
      }

    return results.affected ?? 0;
  }
}