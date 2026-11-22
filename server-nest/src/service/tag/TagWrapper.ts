import { ObjectItem } from "@entity/objectItem.entity";
import { Brackets, ILike, In } from "typeorm";
import { getDataSource } from "@xormon/config/dataSource";
import { San, Storage } from '@xormon/service/metrics/Classes';
import { HwType } from "@entity/hwType.entity";
import { Item } from "@dto/architecture.dto";
import { URL } from '@xormon/service/menu/menu/URL';
import { TagValueItem } from "@entity/tagValueItem.entity";
import { ItemRegexWrapper } from "../architecture/ItemRegexWrapper";
import { ParentRegex, ParentTag } from "@dto/customGroup.dto";
import { Tag } from "@entity/tag.entity";
import { TagValue } from "@entity/tagValue.entity";
import { TagValueRule } from "@entity/tagValueRule.entity";
import { ObjectItemToArchItem, addRootParent } from "../metrics/Definitions";
import { ItemGroupWrapper } from "../custom_group/ItemGroupWrapper";
import { itemMatchesParents } from "./tagParentMatch";

export class TagWrapper {
  static async resolveItemIdSetsForTagValue(tag_value_id: string, includeManual: boolean = true, withDeleted: boolean = false): Promise<{ manual: Set<string>; dynamic: Set<string>; }> {
    const manual = new Set<string>();
    const dynamic = new Set<string>();

    if (includeManual) {
      const legacy = await getDataSource().getRepository(TagValueItem).find({ where: { tag_value_id } });
      legacy.forEach(l => manual.add(l.item_id));
    }

    const rules = await getDataSource().getRepository(TagValueRule).find({ where: { tag_value_id } });
    for (const rule of rules) {
      const group = await ItemGroupWrapper.getItemGroup(rule.item_group_id);
      if (!group) {
        continue;
      }
      const items = await ItemGroupWrapper.getItemsByData(
        ItemGroupWrapper.transformItemGroupEntity(group),
        rule.subsystem,
        rule.hw_type,
        rule.class,
        undefined,
        withDeleted
      );
      items.forEach(i => dynamic.add(i.item_id));
    }

    return { manual, dynamic };
  }

  static async resolveItemIdsForTagValue(tag_value_id: string, withDeleted: boolean = false): Promise<string[]> {
    const { manual, dynamic } = await this.resolveItemIdSetsForTagValue(tag_value_id, true, withDeleted);
    return Array.from(new Set([...manual, ...dynamic]));
  }

  static async resolveRuleItemIdsForTagValue(tag_value_id: string): Promise<string[]> {
    const { dynamic } = await this.resolveItemIdSetsForTagValue(tag_value_id, false);
    return Array.from(dynamic);
  }

  static async resolveItemIdsForTagValues(tag_value_ids: string[], withDeleted: boolean = false): Promise<string[]> {
    const ids = new Set<string>();
    for (const tag_value_id of tag_value_ids) {
      (await this.resolveItemIdsForTagValue(tag_value_id, withDeleted)).forEach(id => ids.add(id));
    }
    return Array.from(ids);
  }

  static async resolveDynamicTagsForItems(
    item_ids: string[],
    subsystem?: string
  ): Promise<{ [item_id: string]: { label: string; category: string; tag_value_id: string; }[]; }> {
    const result: { [item_id: string]: { label: string; category: string; tag_value_id: string; }[]; } = {};
    if (!item_ids || item_ids.length === 0) {
      return result;
    }
    const idSet = new Set(item_ids);

    const rules = await getDataSource().getRepository(TagValueRule).find({
      where: subsystem ? { subsystem } : {},
      relations: { tagValue: { tagLabel: true } },
    });

    for (const rule of rules) {
      const tv = rule.tagValue;
      if (!tv || !tv.tagLabel) {
        continue;
      }
      const group = await ItemGroupWrapper.getItemGroup(rule.item_group_id);
      if (!group) {
        continue;
      }
      const items = await ItemGroupWrapper.getItemsByData(
        ItemGroupWrapper.transformItemGroupEntity(group),
        rule.subsystem,
        rule.hw_type,
        rule.class
      );

      const label = tv.value === 'self' ? tv.tagLabel.label : tv.value;
      const category = tv.tagLabel.include_self ? '' : tv.tagLabel.label;

      for (const it of items) {
        if (!idSet.has(it.item_id)) {
          continue;
        }
        if (!result[it.item_id]) {
          result[it.item_id] = [];
        }
        if (!result[it.item_id].some(t => t.tag_value_id === tv.tag_value_id)) {
          result[it.item_id].push({ label, category, tag_value_id: tv.tag_value_id });
        }
      }
    }

    return result;
  }

  static async getTagLabelsForItemIds(item_ids: string[], subsystem?: string): Promise<{ [item_id: string]: string[]; }> {
    const result: { [item_id: string]: Set<string>; } = {};
    if (!item_ids || item_ids.length === 0) {
      return {};
    }
    const add = (item_id: string, label: string) => (result[item_id] ??= new Set()).add(label);

    const manual = await getDataSource().getRepository(TagValueItem).find({
      where: { item_id: In(item_ids) },
      relations: { tagValue: { tagLabel: true } },
    });
    for (const tagItem of manual) {
      const tv = tagItem.tagValue;
      if (!tv?.tagLabel) {
        continue;
      }
      add(tagItem.item_id, tv.value === 'self' ? tv.tagLabel.label : tv.value + ':' + tv.tagLabel.label);
    }

    const dynamic = await this.resolveDynamicTagsForItems(item_ids, subsystem);
    for (const item_id in dynamic) {
      for (const t of dynamic[item_id]) {
        add(item_id, t.category ? `${t.label}:${t.category}` : t.label);
      }
    }

    return Object.fromEntries(Object.entries(result).map(([item_id, labels]) => [item_id, Array.from(labels)]));
  }

  // returns items based on tag labels, hw_type, and subsystem + filtered by parent
  static async getItemsByTagParents(parents: string[], tags: string[], hwTypeOrClass: string, intersection: boolean = false, subsystem?: string): Promise<Item[]> {

    if (tags.length === 0) {
      return [];
    }

    if (parents.length === 0) {
      return await TagWrapper.getItemsByTag(tags, hwTypeOrClass, intersection, subsystem);
    }

    let parentsString = '';

    const operatedParents = parents.map(parent => 'parents.parent = \'' + parent + '\'');
    parentsString = intersection ? operatedParents.join(' AND ') : operatedParents.join(' OR ');

    const itemTemp = await getDataSource().getRepository(ObjectItem)
      .createQueryBuilder('object_items')
      .leftJoin('object_items.parents', 'parents')
      .where(parentsString)

    if (hwTypeOrClass === 'storage' || hwTypeOrClass === 'san') {
      const hwTypes = (await getDataSource().getRepository(HwType).findBy({ class: hwTypeOrClass }))
        .map(hwType => hwType.hw_type);

      itemTemp.andWhere('object_items.hw_type IN (:...hwTypes)', {
        hwTypes: hwTypes
      })
    } else {
      itemTemp.andWhere('object_items.hw_type = :hwType', {
        hwType: hwTypeOrClass
      })
    }

    if (subsystem) {
      itemTemp.andWhere('object_items.subsystem = :subsystem', {
        subsystem: subsystem
      })
    }

    if (tags) {
      let tagsString = '';
      const operatedTags = tags.map(tag => 'tags.tag = \'' + tag + '\'');

      // construct an union of tags
      tagsString = operatedTags.join(' OR ');
      itemTemp.andWhere('object_items.item_id IN ' +
        '(SELECT tag_items.item_id FROM tag_items ' +
        'INNER JOIN tags ON tag_items.tag_id = tags.tag_id ' +
        'WHERE ' + tagsString + ')',
      )
    }

    const objectItems = await itemTemp.orderBy('object_items.label', 'ASC').getMany();
    return objectItems.map(objectItem => ({
      item_id: objectItem.item_id,
      label: objectItem.label,
      hw_type: objectItem.hw_type,
      subsystem: objectItem.subsystem,
    }));
  }

  // returns items based on tag labels, hw_type, and subsystem
  static async getItemsByTag(tags: string[], hwTypeOrClass: string, intersection: boolean = false, subsystem?: string): Promise<Item[]> {

    if (tags.length === 0) {
      return [];
    }

    let hwTypes: string[] = [];

    if (hwTypeOrClass === 'storage') {
      hwTypes = Object.keys(Storage.technology);
    } else if (hwTypeOrClass === 'san') {
      hwTypes = Object.keys(San.technology);
    }
    else {
      hwTypes.push(hwTypeOrClass);
    }

    let tagsString = '';

    // construct an intersection or union of tags
    const operatedTags = tags.map(tag => 'tags.tag = \'' + tag + '\'');
    tagsString = intersection ? operatedTags.join(' AND ') : operatedTags.join(' OR ');

    let objectItems = await getDataSource()
      .getRepository(ObjectItem)
      .createQueryBuilder('object_items')
      .where(
        'object_items.hw_type IN (:...hwTypes)',
        { hwTypes: hwTypes }
      )
      // subsystem is optional
      .andWhere(
        subsystem ? 'object_items.subsystem = :subsystem' : '1=1',
        { subsystem: subsystem }
      )
      .andWhere('object_items.item_id IN ' +
        '(SELECT tag_items.item_id FROM tag_items ' +
        'INNER JOIN tags ON tag_items.tag_id = tags.tag_id ' +
        'WHERE ' + tagsString + ')',
      )
      .orderBy('object_items.label', 'ASC')
      .getMany();
    return objectItems.map(objectItem => ({
      item_id: objectItem.item_id,
      label: objectItem.label,
      hw_type: objectItem.hw_type,
      subsystem: objectItem.subsystem,
    }));
  }

  // finds and returns all items for a given tag name
  static getFullItemsForTag(tagToUse: string): Promise<Item[]> {
    return getDataSource().getRepository(ObjectItem)
      .createQueryBuilder('object_items')
      .leftJoinAndSelect("object_items.hw_type_entity", "hw_types")
      .leftJoinAndSelect("hw_types._class", "class")
      .leftJoinAndSelect("object_items.tags", "tag_items")
      .leftJoinAndSelect("tag_items._tag", "tags")
      .where('tags.tag = :tagToUse', { tagToUse: tagToUse })
      .getMany()
      .then(items => {
        return items.map(item => {
          return {
            item_id: item.item_id,
            label: item.label,
            hw_type: item.hw_type,
            subsystem: item.subsystem,
            class: item.hw_type_entity._class?.label,
            parents:
              item.parents ? item.parents.map(parent => ({
                item_id: parent._parent.item_id,
                label: parent._parent.label,
                hw_type: parent._parent.hw_type,
                subsystem: parent._parent.subsystem,
                class: parent._parent.hw_type_entity?._class?.label,
                url: URL.generate(parent._parent.hw_type, parent._parent.subsystem, parent._parent.item_id),
              })) : [],
            url: URL.generate(item.hw_type, item.subsystem, item.item_id),
          };
        });
      });
  }

  // finds and returns all items for a given tag id
  static getFullItemsForTagById(tagIdToUse: string): Promise<Item[]> {
    return getDataSource().getRepository(ObjectItem)
      .createQueryBuilder('object_items')
      .leftJoinAndSelect("object_items.hw_type_entity", "hw_types")
      .leftJoinAndSelect("hw_types._class", "class")
      .leftJoinAndSelect("object_items.tags", "tags")
      .where('tags.tag_id = :tagIdToUse', { tagIdToUse: tagIdToUse })
      .getMany()
      .then(items => {
        return items.map(item => {
          return {
            item_id: item.item_id,
            label: item.label,
            hw_type: item.hw_type,
            subsystem: item.subsystem,
            class: item.hw_type_entity._class?.label,
            parents: null,
            url: URL.generate(item.hw_type, item.subsystem, item.item_id),
          };
        });
      });
  }

  // Method that returns full object items for an array of item ids
  static async getFullItemsForItemIds(itemIds: string[]): Promise<Item[]> {

    return getDataSource().getRepository(ObjectItem)
      .createQueryBuilder('object_items')
      .leftJoinAndSelect("object_items.hw_type_entity", "hw_types")
      .leftJoinAndSelect("hw_types._class", "class")
      .leftJoinAndSelect("object_items.parents", "parents")
      .leftJoinAndSelect("parents._parent", "parent_items")
      .where('object_items.item_id IN (:...itemIds)', { itemIds: itemIds })
      .andWhere('object_items.deleted_at IS NULL')
      .getMany()
      .then(itemsWithRelations => {
        let transformedItems = itemsWithRelations.map(item => {
          return {
            item_id: item.item_id,
            label: item.label,
            hw_type: item.hw_type,
            subsystem: item.subsystem,
            class: item.hw_type_entity?._class?.label,
            parents: item.parents ? ObjectItemToArchItem(item.parents.map(parent => parent._parent)) : [],
            url: URL.generate(item.hw_type, item.subsystem, item.item_id),
          } as Item;
        })
        let itemsWithRootParents = addRootParent(transformedItems);
        return itemsWithRootParents;
      });
  }

  static async getFilteredItemsForItemIds(item_ids: string[], hw_type: string, subsystem: string, class_name: string) {
    return getDataSource().getRepository(ObjectItem).find({
      relations: {
        hw_type_entity: {
          _class: true
        },
        parents: {
          _parent: {
            hw_type_entity: true
          }
        }
      },
      where: {
        item_id: In(item_ids),
        hw_type: hw_type ? hw_type : undefined,
        subsystem: subsystem ? subsystem : undefined,
        hw_type_entity: {
          class: class_name ?? undefined
        }
      }
    }).then(itemsWithRelations => {
      let transformedItems = itemsWithRelations.map(item => {
        return {
          item_id: item.item_id,
          label: item.label,
          hw_type: item.hw_type,
          subsystem: item.subsystem,
          class: item.hw_type_entity?._class?.label,
          parents: item.parents ? ObjectItemToArchItem(item.parents.map(parent => parent._parent)) : [],
          url: URL.generate(item.hw_type, item.subsystem, item.item_id),
        } as Item;
      });

      let itemsWithRootParents = addRootParent(transformedItems);

      return itemsWithRootParents;
    });
  }
  // for search
  static async getFullObjectItemsForItemIds(itemIds: string[]): Promise<ObjectItem[]> {
    return getDataSource().getRepository(ObjectItem)
      .createQueryBuilder('object_items')
      .leftJoinAndSelect("object_items.hw_type_entity", "hw_types")
      .leftJoinAndSelect("hw_types._class", "class")
      .leftJoinAndSelect("object_items.parents", "parents")
      .leftJoinAndSelect("parents._parent", "parent_items")
      .where('object_items.item_id IN (:...itemIds)', { itemIds: itemIds })
      .getMany();
  }

  static async getScopedObjectItemsByIds(item_ids: string[], hwTypeOrClass: string, subsystem: string, withDeleted?: boolean): Promise<ObjectItem[]> {
    if (!item_ids || item_ids.length === 0) {
      return [];
    }
    const hwTypes = ['storage', 'san', 'virtualization', 'lan'].includes(hwTypeOrClass)
      ? ItemRegexWrapper.getClassHwTypes(hwTypeOrClass)
      : [hwTypeOrClass];

    return await getDataSource().getRepository(ObjectItem).find({
      where: {
        item_id: In(item_ids),
        hw_type: In(hwTypes),
        subsystem: subsystem,
      },
      withDeleted: withDeleted === true ? true : undefined
    });
  }


  static async filterItemIdsByParents(
    item_ids: string[],
    parents: { intersection?: boolean; item_ids?: string[]; regex?: ParentRegex[]; tags?: ParentTag[]; },
    hwTypeOrClass: string,
    subsystem: string,
    withDeleted?: boolean
  ): Promise<ObjectItem[]> {
    if (!item_ids || item_ids.length === 0) {
      return [];
    }

    const hwTypes = ['storage', 'san', 'virtualization', 'lan'].includes(hwTypeOrClass)
      ? ItemRegexWrapper.getClassHwTypes(hwTypeOrClass)
      : [hwTypeOrClass];

    const candidates = await getDataSource().getRepository(ObjectItem).find({
      relations: { parents: { _parent: true } },
      where: {
        item_id: In(item_ids),
        hw_type: In(hwTypes),
        subsystem: subsystem,
      },
      withDeleted: withDeleted === true ? true : undefined
    });

    if (!parents) {
      return candidates;
    }

    const tagMemberSets: { [tag_value_id: string]: Set<string>; } = {};
    if (parents.tags && parents.tags.length >= 1) {
      for (const pt of parents.tags) {
        tagMemberSets[pt.tag_id] = new Set(await this.resolveItemIdsForTagValue(pt.tag_id, withDeleted));
      }
    }

    return candidates.filter(it => itemMatchesParents(it, parents, tagMemberSets));
  }

  // ITEM GROUP WRAPPER
  static async getItems(hwTypeOrClass: string, subsystem: string, tags: string[], withDeleted?: boolean) {
    const hwTypes = ['storage', 'san', 'virtualization', 'lan'].includes(hwTypeOrClass)
      ? ItemRegexWrapper.getClassHwTypes(hwTypeOrClass)
      : [hwTypeOrClass]

    let items = await getDataSource().getRepository(ObjectItem).find({
      relations: {
        tag_value_items: true
      }, where: {
        subsystem: subsystem,
        hw_type: In(hwTypes),
        tag_value_items: {
          tag_value_id: In(tags)
        }
      },
      withDeleted: withDeleted === true ? true : undefined
    })

    return items;
  }

  static async getItemsByParents(parents: string[], hwTypeOrClass: string, subsystem: string, tags: string[], intersection: boolean = false, withDeleted?: boolean): Promise<ObjectItem[]> {
    if (tags.length === 0) {
      return [];
    }
    if (!parents || parents.length === 0) {
      return await this.getItems(hwTypeOrClass, subsystem, tags, withDeleted);
    }

    const hwTypes = ['storage', 'san', 'virtualization', 'lan'].includes(hwTypeOrClass)
      ? ItemRegexWrapper.getClassHwTypes(hwTypeOrClass)
      : [hwTypeOrClass]

    let items = await getDataSource().getRepository(ObjectItem).find({
      relations: {
        parents: true,
        tag_value_items: true
      }, where: {
        subsystem: subsystem,
        hw_type: In(hwTypes),
        parents: {
          parent: In(parents)
        },
        tag_value_items: {
          tag_value_id: In(tags)
        }
      },
      withDeleted: withDeleted === true ? true : undefined
    })

    if (intersection) {
      items = items.filter(item => item.parents.length === parents.length)
    }

    return items;
  }

  static async getItemsByRegexParentsRegex(parentsRegex: ParentRegex[], hwTypeOrClass: string, subsystem: string, tags: string[], intersection: boolean = false, withDeleted?: boolean): Promise<ObjectItem[]> {
    if (tags.length === 0) {
      return [];
    }
    if (!parentsRegex || parentsRegex.length === 0) {
      return await this.getItems(hwTypeOrClass, subsystem, tags, withDeleted);
    }

    if (intersection) {

      let queryBuilder = getDataSource().getRepository(ObjectItem)
        .createQueryBuilder('object_items')
        .leftJoin("object_items.parents", "parents")
        .leftJoin("object_items.tag_value_items", "tag_value_items");

      let c = 1;
      for (const parentRegex of parentsRegex) {
        queryBuilder = queryBuilder.leftJoin("object_items.parents", `parents${c}`)
          .leftJoin(`parents${c}._parent`, `parent${c}`);
        c++;
      }

      if (['storage', 'san', 'virtualization', 'lan'].includes(hwTypeOrClass)) {
        const hwTypes = ItemRegexWrapper.getClassHwTypes(hwTypeOrClass);
        queryBuilder = queryBuilder.where('object_items.hw_type IN (:...hwTypes) AND object_items.subsystem = :subsystem AND tag_value_items.tag_value_id IN (:...tags)', {
          hwTypes: hwTypes,
          subsystem: subsystem,
          tags: tags
        })
      } else {
        queryBuilder = queryBuilder.where('object_items.hw_type = :hwType AND object_items.subsystem = :subsystem AND tag_value_items.tag_value_id IN (:...tags)', {
          hwType: hwTypeOrClass,
          subsystem: subsystem,
          tags: tags
        })
      }

      const useAlias = await ItemRegexWrapper.isAnyAlias(withDeleted);

      queryBuilder = queryBuilder.andWhere(
        new Brackets((qb) => {
          let i = 1;
          for (const parentRegex of parentsRegex) {
            const parentRegexFilter = useAlias
              ? `((parent${i}.label ~ :regex${i} and parent${i}.alias is null) OR (parent${i}.alias ~ :regex${i} and parent${i}.alias is not null))`
              : `parent${i}.label ~ :regex${i}`;
            if (i === 1) {
              qb.where(`parent${i}.subsystem = :subsystem${i} AND ${parentRegexFilter}`, {
                [`subsystem${i}`]: parentRegex.subsystem,
                [`regex${i}`]: parentRegex.regex,
              });
            } else {
              qb.andWhere(`parent${i}.subsystem = :subsystem${i} AND ${parentRegexFilter}`, {
                [`subsystem${i}`]: parentRegex.subsystem,
                [`regex${i}`]: parentRegex.regex,
              });
            }
            i++;
          }
        }),
      );

      if (withDeleted) {
        queryBuilder.withDeleted();
      }

      return await queryBuilder.orderBy('object_items.label', 'ASC')
        .getMany();

    } else {
      let parents: string[] = [];
      for (const parentRegex of parentsRegex) {
        const items = await ItemRegexWrapper.getItemsByRegex(hwTypeOrClass, parentRegex.subsystem, [parentRegex.regex], withDeleted);
        parents = parents.concat(items.map(item => item.item_id));
      }

      if (parents.length === 0) {
        return [];
      }

      return this.getItemsByParents(parents, hwTypeOrClass, subsystem, tags, false, withDeleted);
    }
  }

  static async getItemsByParentsTag(parentTags: ParentTag[], hwTypeOrClass: string, subsystem: string, tags: string[], intersection: boolean = false, withDeleted?: boolean): Promise<ObjectItem[]> {
    if (tags.length === 0) {
      return [];
    }
    if (!parentTags || parentTags.length === 0) {
      return await this.getItems(hwTypeOrClass, subsystem, tags, withDeleted);
    }

    if (intersection) {
      let queryBuilder = getDataSource().getRepository(ObjectItem)
        .createQueryBuilder('object_items')
        .leftJoin("object_items.tag_value_items", "tag_value_items");

      let c = 1;
      for (const parentTag of parentTags) {
        queryBuilder = queryBuilder.leftJoin("object_items.parents", `parents${c}`)
          .leftJoin(`parents${c}._parent`, `parent${c}`)
          .leftJoin(`parent${c}.tag_value_items`, `tag_value_items${c}`);
        c++;
      }

      if (['storage', 'san', 'virtualization', 'lan'].includes(hwTypeOrClass)) {
        const hwTypes = ItemRegexWrapper.getClassHwTypes(hwTypeOrClass);
        queryBuilder = queryBuilder.where('object_items.hw_type IN (:...hwTypes) AND object_items.subsystem = :subsystem AND tag_value_items.tag_value_id IN (:...tags)', {
          hwTypes: hwTypes,
          subsystem: subsystem,
          tags: tags
        })
      } else {
        queryBuilder = queryBuilder.where('object_items.hw_type = :hwType AND object_items.subsystem = :subsystem AND tag_value_items.tag_value_id IN (:...tags)', {
          hwType: hwTypeOrClass,
          subsystem: subsystem,
          tags: tags
        })
      }

      queryBuilder = queryBuilder.andWhere(
        new Brackets((qb) => {
          let i = 1;
          for (const parentTag of parentTags) {
            if (i === 1) {
              qb.where(`tag_value_items${i}.tag_value_id = :tag${i} AND parent${i}.subsystem = :subsystem${i}`, {
                [`tag${i}`]: parentTag.tag_id,
                [`subsystem${i}`]: parentTag.subsystem,
              });
            } else {
              qb.andWhere(`tag_value_items${i}.tag_value_id = :tag${i} AND parent${i}.subsystem = :subsystem${i}`, {
                [`tag${i}`]: parentTag.tag_id,
                [`subsystem${i}`]: parentTag.subsystem,
              });
            }
            i++;
          }
        }),
      );

      if (withDeleted) {
        queryBuilder.withDeleted();
      }

      //console.log(queryBuilder.getSql());

      return await queryBuilder.orderBy('object_items.label', 'ASC')
        .getMany();

    } else {
      let parents: string[] = [];
      const tagValueItems = await getDataSource().getRepository(TagValueItem).find({
        relations: {
          _item: true
        },
        where: parentTags.map(pTag => {
          return {
            tag_value_id: pTag.tag_id,
            _item: {
              subsystem: pTag.subsystem
            }
          }
        }),
        withDeleted: withDeleted === true ? true : undefined
      });

      parents = tagValueItems.map(vItem => vItem.item_id);

      if (parents.length === 0) {
        return [];
      }

      return this.getItemsByParents(parents, hwTypeOrClass, subsystem, tags, false, withDeleted);
    }
  }
  static async tagSearch(tag_label: string, value: string): Promise<ObjectItem[]> {

    const tag = await getDataSource().getRepository(Tag).findOne({ where: { label: ILike(tag_label) } });
    if (!tag) {
      return [];
    }

    const tagValues = await getDataSource().getRepository(TagValue).find({ where: { tag_id: tag.tag_id, value: ILike(value.replaceAll('*', '%')) } });

    if (!tagValues) {
      return [];
    }


    const item_ids = await this.resolveItemIdsForTagValues(tagValues.map(tv => tv.tag_value_id));

    if (item_ids.length === 0) {
      return [];
    }

    return await this.getFullObjectItemsForItemIds(item_ids);
  }

  static async getFilteredItemsbyItemIds(itemIds: string[]) {
    if (itemIds?.length < 1) {
      itemIds = [""];
    }
    return await getDataSource()
    .getRepository(TagValueItem)
    .createQueryBuilder('tag_value_items')
    .where('tag_value_items.item_id IN (:...itemIds)', { itemIds })
    .getMany();

  }

  static async getTagValues() {
    return await getDataSource()
      .getRepository(TagValue)
      .createQueryBuilder('tv')
      .innerJoinAndSelect('tv.tagLabel', 'tags')
      .select([
        'tv.tag_value_id AS tag_id',
        'CASE WHEN tv.value = :value THEN tags.label ELSE tv.value END AS label',
        'tv.createdAt AS created_at',
        'tv.updatedAt AS updated_at'
      ])
      .setParameter('value', 'self')
      .getRawMany();
  }

  static async getTagsLabelsForObjectItemsByItemIds(itemIds) {
    let filteredItems = await this.getFilteredItemsbyItemIds(itemIds);
    let tagValues = await this.getTagValues();

    return filteredItems.map(item => {
      let found = tagValues.find(obj => obj.tag_id === item.tag_value_id);
      return {
        item_id: item.item_id,
        tagLabel: found.label
      };
    });
  }

  static async getTagsForItemIds(itemIds: string[]): Promise<{ [item_id: string]: string[]; }> {
    let filteredItems = await this.getFilteredItemsbyItemIds(itemIds);
    let tagValues = await this.getTagValues();
    let itemsTags = {};

    for (const item of filteredItems) {
      let found = tagValues.find(obj => obj.tag_id === item.tag_value_id);
      itemsTags[item.item_id] && itemsTags[item.item_id].length ? itemsTags[item.item_id].push(found.label) : itemsTags[item.item_id] = [found.label];
    }

    return itemsTags;
  }

  static async getTagsWithCategoryForItemIds(itemIds: string[]): Promise<{ [item_id: string]: string[]; }> {
    let filteredItems = await this.getFilteredItemsbyItemIds(itemIds);
    let tagInfo = await this.getTagInfo();
    let itemsTags = {};

    const pushLabel = (item_id: string, label: string) => {
      if (itemsTags[item_id] && itemsTags[item_id].length) {
        if (!itemsTags[item_id].includes(label)) {
          itemsTags[item_id].push(label);
        }
      } else {
        itemsTags[item_id] = [label];
      }
    };

    for (const item of filteredItems) {
      if (tagInfo[item.tag_value_id]) {
        const category = tagInfo[item.tag_value_id]?.category ? tagInfo[item.tag_value_id].category + "/" : "";
        pushLabel(item.item_id, `${category + tagInfo[item.tag_value_id].label}`);
      }
    }

    const dynamic = await this.resolveDynamicTagsForItems(itemIds);
    for (const item_id in dynamic) {
      for (const t of dynamic[item_id]) {
        const category = t.category ? t.category + "/" : "";
        pushLabel(item_id, `${category + t.label}`);
      }
    }

    return itemsTags;
  }

  static async getTagInfo(): Promise<{ [tag_id: string]: { label: string, category: string, value_id: string; }; }> {
    const tagRepository = getDataSource().getRepository(TagValue);
    const tags = await tagRepository.find({
      relations: {
        tagLabel: true
      }
    });

    let tagInfo = {};

    for (const tag of tags) {
      if (tag.tagLabel.include_self) {
        tagInfo[tag.tag_value_id] = {
          label: tag.tagLabel.label,
          category: "",
          value_id: tag.tag_value_id
        };
      } else {
        tagInfo[tag.tag_value_id] = {
          label: tag.value,
          category: tag.tagLabel.label,
          value_id: tag.tag_value_id
        };
      }
    }

    return tagInfo;
  }

  static async getTagsWithCategoryForSearchResult() {
    const tagRepository = getDataSource().getRepository(TagValue);
    const tags = await tagRepository.find({
      relations: {
        tagLabel: true
      }
    });
    return tags.map(tag => {
      if (tag.tagLabel.include_self) {
        return {
          tagLabel: tag.tagLabel.label,
          tagCategory: null,
          tagId: tag.tag_value_id
        }
      } else {
        return {
          tagLabel: tag.value,
          tagCategory: tag.tagLabel.label,
          tagId: tag.tag_value_id
        }
      }
    })
  }
}
