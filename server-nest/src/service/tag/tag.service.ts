import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Tag } from '@entity/tag.entity';
import { TagValue } from '@entity/tagValue.entity';
import { TagValueItem } from '@entity/tagValueItem.entity';
import { TagValueRule } from '@entity/tagValueRule.entity';
import { ItemGroup as ItemGroupData } from '@dto/customGroup.dto';
import { ItemGroupWrapper } from '@xormon/service/custom_group/ItemGroupWrapper';
import { XormonException } from '@xormon/exception/xormon.exception';
import { Repository, ILike, createQueryBuilder, In } from 'typeorm';
import { TagWrapper } from './TagWrapper';
import { TagCategoriesResponseDTO, TagResponseDTO } from '@dto/tag.dto';
import { Any, Not } from "typeorm";
import { Item, ItemsResponseDTO } from '@dto/architecture.dto';
import { getDataSource } from "@xormon/config/dataSource";
import { ObjectItem } from '@entity/objectItem.entity';
import { request } from "http";
import { AuditEvent, auditEventId } from '@entity/auditEvent.entity';
import { Audit } from '@xormon/service/configuration/Audit';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';

@Injectable()
export class TagService {
  constructor(
    @InjectRepository(Tag) private tagRepository: Repository<Tag>,
    @InjectRepository(TagValue) private tagValueRepository: Repository<TagValue>,
    @InjectRepository(TagValueItem) private tagValueItemRepository: Repository<TagValueItem>,
    @InjectRepository(TagValueRule) private tagValueRuleRepository: Repository<TagValueRule>,

  ) { }


  private assertNoTagReferences(rule: ItemGroupData) {
    const referencesTag =
      (rule?.tags && rule.tags.length > 0) ||
      (rule?.parents?.tags && rule.parents.tags.length > 0) ||
      (rule?.exclude?.tags && rule.exclude.tags.length > 0);
    if (referencesTag) {
      throw new XormonException('Tag rules cannot reference other tags.', HttpStatus.BAD_REQUEST);
    }
  }

  async listTagValueRules(tag_value_id: string) {
    const rules = await this.tagValueRuleRepository.find({ where: { tag_value_id } });
    return await this.enrichRules(rules);
  }

  async listTagValueRulesByTagId(tag_id: string) {
    const tagValue = await this.tagValueRepository.findOne({ where: { tag_id, value: 'self' } });
    if (!tagValue) {
      return [];
    }
    return await this.listTagValueRules(tagValue.tag_value_id);
  }

  private async enrichRules(rules: TagValueRule[]) {
    return await Promise.all(rules.map(async rule => {
      const group = await ItemGroupWrapper.getItemGroup(rule.item_group_id);
      return {
        tag_value_rule_id: rule.tag_value_rule_id,
        tag_value_id: rule.tag_value_id,
        class: rule.class,
        hw_type: rule.hw_type,
        subsystem: rule.subsystem,
        // single source of truth, same shape as the POST /v1/value/rule body
        // (regex, item_ids, exclude.{regex,item_ids}, parents incl. intersection)
        rule: group ? ItemGroupWrapper.transformItemGroupEntity(group) : null,
      };
    }));
  }

  private assertRuleNotEmpty(rule: ItemGroupData) {
    const hasRegex = (rule?.regex ?? []).some(r => (r ?? '').trim().length > 0);
    const hasItems = (rule?.item_ids ?? []).length > 0;
    if (!hasRegex && !hasItems) {
      throw new XormonException('Tag rule must contain a regex or at least one item.', HttpStatus.BAD_REQUEST);
    }
  }

  private ruleSignature(rule: ItemGroupData, className: string, hw_type: string, subsystem: string): string {
    const norm = (values?: string[]) => [...(values ?? [])].map(v => (v ?? '').trim()).filter(Boolean).sort();

    const parentsSignature = (() => {
      const parents = rule?.parents;
      if (!parents) {
        return null;
      }
      const item_ids = norm(parents.item_ids);
      const regex = (parents.regex ?? []).map(r => `${r.subsystem}|${r.regex}`).sort();
      if (item_ids.length === 0 && regex.length === 0) {
        return null;
      }
      return { intersection: parents.intersection === true, item_ids, regex };
    })();

    return JSON.stringify({
      class: className ?? null,
      hw_type: hw_type ?? null,
      subsystem: subsystem ?? null,
      regex: norm(rule?.regex),
      item_ids: norm(rule?.item_ids),
      exclude_regex: norm(rule?.exclude?.regex),
      exclude_item_ids: norm(rule?.exclude?.item_ids),
      parents: parentsSignature,
    });
  }

  private async assertRuleNotDuplicate(tag_value_id: string, signature: string) {
    const existingRules = await this.tagValueRuleRepository.find({ where: { tag_value_id } });
    for (const existing of existingRules) {
      const group = await ItemGroupWrapper.getItemGroup(existing.item_group_id);
      if (!group) {
        continue;
      }
      const existingSignature = this.ruleSignature(
        ItemGroupWrapper.transformItemGroupEntity(group),
        existing.class,
        existing.hw_type,
        existing.subsystem
      );
      if (existingSignature === signature) {
        throw new XormonException('An identical rule already exists for this tag.', HttpStatus.CONFLICT);
      }
    }
  }

  async saveTagValueRule(tag_value_id: string, rule: ItemGroupData, className: string, hw_type: string, subsystem: string): Promise<TagValueRule> {
    this.assertNoTagReferences(rule);
    this.assertRuleNotEmpty(rule);

    const tagValue = await this.tagValueRepository.findOne({ where: { tag_value_id } });
    if (!tagValue) {
      throw new XormonException(`tag_value ${tag_value_id} does not exist`, HttpStatus.BAD_REQUEST);
    }

    await this.assertRuleNotDuplicate(tag_value_id, this.ruleSignature(rule, className, hw_type, subsystem));

    const item_group_id = await ItemGroupWrapper.saveItemGroup(rule);
    const entity = this.tagValueRuleRepository.create({
      tag_value_id,
      item_group_id,
      class: className,
      hw_type: hw_type ?? null,
      subsystem: subsystem ?? null,
    });
    return await this.tagValueRuleRepository.save(entity);
  }

  async saveTagValueRuleByTagId(tag_id: string, rule: ItemGroupData, className: string, hw_type: string, subsystem: string): Promise<TagValueRule> {
    const tagValue = await this.tagValueRepository.findOne({ where: { tag_id, value: 'self' } });
    if (!tagValue) {
      throw new XormonException('This tag cannot hold rules (missing value self)', HttpStatus.BAD_REQUEST);
    }
    return await this.saveTagValueRule(tagValue.tag_value_id, rule, className, hw_type, subsystem);
  }

  async deleteTagValueRule(tag_value_rule_id: string): Promise<TagValueRule> {
    const rule = await this.tagValueRuleRepository.findOne({ where: { tag_value_rule_id } });
    if (!rule) {
      throw new XormonException(`Rule ${tag_value_rule_id} does not exist`, HttpStatus.BAD_REQUEST);
    }
    await ItemGroupWrapper.deleteItemGroup(rule.item_group_id);
    return rule;
  }

  private async deleteRuleItemGroupsForTagValues(tag_value_ids: string[]): Promise<void> {
    if (!tag_value_ids || tag_value_ids.length === 0) {
      return;
    }
    const rules = await this.tagValueRuleRepository.find({ where: { tag_value_id: In(tag_value_ids) } });
    for (const rule of rules) {
      await ItemGroupWrapper.deleteItemGroup(rule.item_group_id);
    }
  }

  private async deleteRuleItemGroupsForTag(tag_id: string): Promise<void> {
    const tagValues = await this.tagValueRepository.find({ where: { tag_id } });
    await this.deleteRuleItemGroupsForTagValues(tagValues.map(tv => tv.tag_value_id));
  }

  async listAllTags(): Promise<Tag[]> {
    return await this.tagRepository.find({
      order: {
        label: "ASC"
      }
    });
  }

  async listAllTagValues(): Promise<TagValue[]> {
    return await this.tagValueRepository.find();
  }

  async listAllTagValueItems(): Promise<TagValueItem[]> {
    return await this.tagValueItemRepository.find();
  }

  async listTagValuesByTagId(tag_id: string) {
    return await this.tagValueRepository.find({ where: { tag_id: tag_id } });
  }

  async listTagValueItemsByItem(item_id: string) {
    return await this.tagValueItemRepository.find({ where: { item_id: item_id } });
  }

  async findTagValuesByLabel(tag_label: string, ci?:boolean) {
    const tag = await(ci ? this.tagRepository.findOne({ where: { label: ILike( tag_label) } })
      : this.tagRepository.findOne({ where: { label: tag_label } }));
    if (!tag) {
      return [];
    }
    return await this.tagValueRepository.find({ where: { tag_id: tag.tag_id } });
  }
  async findTagValueByLabel(tag_label: string, value: string) {
    return await this.tagValueRepository.findOne({ where: { value: value, tag_id: (await this.findTagByName(tag_label)).tag_id } });
  }

  async findTagValueById(tag_id: string, value: string) {
    return await this.tagValueRepository.findOne({ where: { tag_id: tag_id, value: value } });
  }

  async getItemsForTag(tag_label: string) {
    // first find 'self' value of the tag_label in TagValues, get the tag_value_id then for it find all items
    const tag = await this.tagRepository.findOne({ where: { label: tag_label } });
    if (!tag) {
      return [];
    }
    const tagValue = await this.tagValueRepository.findOne({ where: { tag_id: tag.tag_id, value: "self" } });
    if (!tagValue) {
      return [];
    }
    return await this.getItemsForTagValueId(tagValue.tag_value_id);
  }

  async getTagValueValueByTagValueId(tag_value_id: string) {
    return await this.tagValueRepository.findOne( {
      where: {
        tag_value_id: tag_value_id
      },
      select: {
        value: true
      }
    })
  }

  async getItemIdsForTagValueId(tag_value_id: string | string[]) {
    if (!Array.isArray(tag_value_id)) {
      tag_value_id = [ tag_value_id ];
    }
    const tagValueItems = await this.tagValueItemRepository.find({ where: { tag_value_id: Any(tag_value_id) } });
    const item_ids = [...new Set(tagValueItems.map(tagValueItem => tagValueItem.item_id))];
    return item_ids;
  }

  private splitItemsBySource(items: Item[], manual: Set<string>, dynamic: Set<string>): Item[] {
    const itemsById = new Map(items.map(item => [item.item_id, item]));
    const withSource = (ids: string[], is_dynamic: boolean): Item[] => ids
      .map(id => itemsById.get(id))
      .filter((item): item is Item => item !== undefined)
      .map(item => ({ ...item, is_dynamic }));
    // an item both pinned and matched by a rule is listed once, as static
    const dynamicOnly = Array.from(dynamic).filter(id => !manual.has(id));
    return [...withSource(Array.from(manual), false), ...withSource(dynamicOnly, true)];
  }

  async getItemsForTagValueId(tag_value_id: string): Promise<Item[]> {
    const { manual, dynamic } = await TagWrapper.resolveItemIdSetsForTagValue(tag_value_id);
    const item_ids = Array.from(new Set([...manual, ...dynamic]));
    if (item_ids.length === 0) {
      return [];
    }

    const items = await TagWrapper.getFullItemsForItemIds(item_ids);
    return this.splitItemsBySource(items, manual, dynamic);
  }

  async getFilteredItemsForTagValueId(tag_value_id: string, hw_type: string, subsystem: string, class_name: string): Promise<Item[]> {
    const { manual, dynamic } = await TagWrapper.resolveItemIdSetsForTagValue(tag_value_id);
    const item_ids = Array.from(new Set([...manual, ...dynamic]));

    if (item_ids.length === 0) {
      return [];
    }

    const items = await TagWrapper.getFilteredItemsForItemIds(item_ids, hw_type, subsystem, class_name);
    return this.splitItemsBySource(items, manual, dynamic);
  }

  async getItemsForTagId(tag_id: string) {
    // first find self of the tag_id, get the tag_value_id then for it find all items
    const tagValue = await this.tagValueRepository.findOne({ where: { tag_id: tag_id, value: "self" } });
    if (!tagValue) {
      return [];
    }
    return await this.getItemsForTagValueId(tagValue.tag_value_id);
  }

  async getItemIdsForTagId(tag_id: string) {
    const tagValues = await this.tagValueRepository.find({
      where: {
        tag_id: tag_id,
      }
    });
    if (!tagValues) {
      return [];
    }
    return await this.getItemIdsForTagValueId(tagValues.map(tv => tv.tag_value_id));
  }

  async listTagValueItemsByValueId(tag_value_id: string) {
    return await this.tagValueItemRepository.find({ where: { tag_value_id: tag_value_id } });
  }

  async deleteTagValueItems(item_ids: string[], tag_value_id: string) {
    await Promise.all(item_ids.map(item_id =>
      this.tagValueItemRepository.delete({ item_id: item_id, tag_value_id: tag_value_id })
    ));
  }

  async saveTag(label: string, user_id: number, include_self: boolean = false): Promise<Tag> {
    const newTagLabel = this.tagRepository.create({ label, user_id, include_self });
    await this.tagRepository.save(newTagLabel);
    return this.findTagByName(label);
}

  async updateTag(oldLabelToUse: string, newLabelToUse: string, includeSelfToUse: boolean, user_id: number) {
    if (includeSelfToUse) {
      await this.saveTagValue("self", (await this.findTagByName(oldLabelToUse)).tag_id, user_id);
    }

    return await this.tagRepository.update({ label: oldLabelToUse }, { label: newLabelToUse, include_self: includeSelfToUse });
  }

  async saveTagValue(value: string, tag_id: string, user_id: number) {
    const existingTagValue = await this.tagValueRepository.findOne({ where: { value, tag_id } });
    if (!existingTagValue) {
        const newTagValue = this.tagValueRepository.create({ value, tag_id, user_id });
        return this.tagValueRepository.save(newTagValue);
    }
  }

  async saveTagValueByName(value: string, tag_label: string, user_id: number) {
    const tag = await this.tagRepository.findOne({ where: { label: tag_label } });
    if (!tag) {
        throw new XormonException(`Tag with name ${tag_label} does not exist`, HttpStatus.BAD_REQUEST);
    }
    const newTagValue = this.tagValueRepository.create({ value, tag_id: tag.tag_id, user_id });
    return this.tagValueRepository.save(newTagValue);
  }

  async updateTagValueByName(old_value: string, new_value: string, label: string, user_id: number) {
    const tag = await this.tagRepository.findOne({ where: { label: label } });
    if (!tag) {
      throw new XormonException(`Tag with name ${label} does not exist`, HttpStatus.BAD_REQUEST)
    }
    return await this.tagValueRepository.update({ value: old_value, tag_id: tag.tag_id }, { value: new_value, tag_id: tag.tag_id });
  }

  async saveTagValueItems(item_ids: string[], tag_value_id: string) {
    // manual items stay even when a rule also matches them, so deleting the rule keeps them tagged
    const manualItemIds = Array.from(new Set(item_ids ?? []));

    // delete already present items for given tag value id, add new items
    await this.tagValueItemRepository.delete({ tag_value_id: tag_value_id });
    const tags = await this.tagValueItemRepository.save(manualItemIds.map(item_id => {
      return { item_id: item_id, tag_value_id: tag_value_id };
    }));

    return {
      tag_id: tags.length > 0 ? tags[0].tag_value_id : tag_value_id,
      items_ids: tags.map(tag => tag.item_id)
    }
  }

  async updateTagValueItems(item_ids: string[], tag_value_id: string) {
    // add value:item pairings by array of item_ids and tag_value_id if not already present
    const newTagValueItems = await Promise.all(item_ids.map(async item_id => {
      const existingItem = await this.tagValueItemRepository.findOne({ where: { item_id: item_id, tag_value_id: tag_value_id } });
      if (!existingItem) {
        return { item_id: item_id, tag_value_id: tag_value_id };
      }
      return null;
    }));

    const itemsToSave = newTagValueItems.filter(item => item !== null);

    if (itemsToSave.length > 0) {
      await this.tagValueItemRepository.save(itemsToSave);
    }
  }

  async updateTagValueById(old_value: string, new_value: string, tag_id: string, user_id: number) {
    return await this.tagValueRepository.update({ value: old_value, tag_id: tag_id }, { value: new_value, user_id: user_id });
  }

  async saveTagValueItem(item_id: string, tag_value_id: string) {
    const newTagValueItem = this.tagValueItemRepository.create({ item_id, tag_value_id });
    return this.tagValueItemRepository.save(newTagValueItem);
  }

  async findTagByName(label: string): Promise<Tag> {
    return await this.tagRepository.findOne({ where: { label: label } });
  }

  async findTagById(tag_id: string): Promise<Tag> {
    return await this.tagRepository.findOne({ where: { tag_id: tag_id } });
  }

  async deleteTagByName(label: string) {
    const tagToDelete = await this.findTagByName(label);
    if (!tagToDelete) {
      throw new XormonException(`Tag with name ${label} does not exist`, HttpStatus.BAD_REQUEST)
    }
    await this.deleteRuleItemGroupsForTag(tagToDelete.tag_id);
    await this.tagRepository.delete({ label: label });
    return tagToDelete;
  }
  async deleteTagById(tag_id: string) {
    const tagToDelete = await this.findTagById(tag_id);
    if (!tagToDelete) {
      throw new XormonException(`Tag with id ${tag_id} does not exist`, HttpStatus.BAD_REQUEST)
    }
    await this.deleteRuleItemGroupsForTag(tag_id);
    await this.tagRepository.delete({ tag_id: tag_id });
    return tagToDelete;
  }

  async deleteTagValueByName(value: string, label: string) {
    const tag = await this.tagRepository.findOne({ where: { label: label } });
    if (!tag) {
      throw new XormonException(`Tag with name ${label} does not exist`, HttpStatus.BAD_REQUEST)
    }
    const tagValueToDelete = await this.tagValueRepository.findOne({ where: { value: value, tag_id: tag.tag_id } });
    if (!tagValueToDelete) {
      throw new XormonException(`TagValue with value ${value} does not exist`, HttpStatus.BAD_REQUEST)
    }
    await this.deleteRuleItemGroupsForTagValues([tagValueToDelete.tag_value_id]);
    await this.tagValueRepository.delete({ value: value, tag_id: tag.tag_id });
    return tagValueToDelete;
  }

  async deleteTagValueById(value: string, tag_id: string) {
    const tagValueToDelete = await this.tagValueRepository.findOne({ where: { value: value, tag_id: tag_id } });
    if (!tagValueToDelete) {
      throw new XormonException(`TagValue with value ${value} does not exist`, HttpStatus.BAD_REQUEST)
    }
    await this.deleteRuleItemGroupsForTagValues([tagValueToDelete.tag_value_id]);
    await this.tagValueRepository.delete({ value: value, tag_id: tag_id });
    return tagValueToDelete;
  }

  async deleteTagValueItem(item_id: string, tag_value_id: string) {
    const tagValueItemToDelete = await this.tagValueItemRepository.findOne({ where: { item_id: item_id, tag_value_id: tag_value_id } });
    if (!tagValueItemToDelete) {
      throw new XormonException(`TagValueItem with item_id ${item_id} and tag_value_id ${tag_value_id} does not exist`, HttpStatus.BAD_REQUEST)
    }
    await this.tagValueItemRepository.delete({ item_id: item_id, tag_value_id: tag_value_id });
    return tagValueItemToDelete;
  }

  async deleteTagValuesById(tag_id: string) {
    const tagValuesToDelete = await this.tagValueRepository.find({ where: { tag_id: tag_id } });
    if (!tagValuesToDelete) {
      throw new XormonException(`TagValues with tag_id ${tag_id} do not exist`, HttpStatus.BAD_REQUEST)
    }
    await this.deleteRuleItemGroupsForTagValues(tagValuesToDelete.map(tv => tv.tag_value_id));
    await this.tagValueRepository.delete({ tag_id: tag_id });
    return tagValuesToDelete;
  }

  async deleteTagValuesByLabel(tag_label: string) {
    const tag = await this.tagRepository.findOne({ where: { label: tag_label } });
    if (!tag) {
      throw new XormonException(`Tag with name ${tag_label} does not exist`, HttpStatus.BAD_REQUEST)
    }
    const tagValuesToDelete = await this.tagValueRepository.find({ where: { tag_id: tag.tag_id } });
    if (!tagValuesToDelete) {
      throw new XormonException(`TagValues with tag_id ${tag.tag_id} do not exist`, HttpStatus.BAD_REQUEST)
    }
    await this.deleteRuleItemGroupsForTagValues(tagValuesToDelete.map(tv => tv.tag_value_id));
    await this.tagValueRepository.delete({ tag_id: tag.tag_id });
    return tagValuesToDelete;
  }

  async deleteTagValuesByItem(item_id: string) {
    const tagValueItemsToDelete = await this.tagValueItemRepository.find({ where: { item_id: item_id } });
    if (!tagValueItemsToDelete) {
      throw new XormonException(`TagValueItems with item_id ${item_id} do not exist`, HttpStatus.BAD_REQUEST)
    }
    await this.tagValueItemRepository.delete({ item_id: item_id });
    return tagValueItemsToDelete;
  }

  async getAllTags() {
    const tagValues = await this.tagValueRepository.find({
      relations: {
        tagLabel: true
      }
    })
    return tagValues.map(tag => {
      return {
        tag_id: tag.tag_value_id,
        label: tag.value === 'self' ? tag.tagLabel.label : tag.value,
        category: tag.tagLabel.include_self ? null : tag.tagLabel.label,
        created_at: tag.createdAt,
        updated_at: tag.updatedAt
      }
    })
  }

  async getAllTagsCategories() {
    const tagsCategories = await this.tagRepository.find({
      where: {
        include_self: false
      }
    })
    return tagsCategories.map(tag => {
      return {
        category_id: tag.tag_id,
        category_label: tag.label,
        created_at: tag.createdAt,
        updated_at: tag.updatedAt
      }
    })
  }

  async getTagsItemsByTagId(tag_value_id) {
    const tagValue = await this.tagValueRepository.findOne({
      where: {
        tag_value_id: tag_value_id
      },
      relations: {
        tagLabel: true
      }
    })

    if (!tagValue) {
      throw new XormonException(`tag_id ${tag_value_id} does not exist`, HttpStatus.NOT_FOUND)
    }

    const item_ids = await TagWrapper.resolveItemIdsForTagValue(tag_value_id);
    const items = item_ids.length > 0
      ? await getDataSource().getRepository(ObjectItem).find({ where: { item_id: In(item_ids) } })
      : [];

    return {
      tag_id: tagValue.tag_value_id,
      label: tagValue.value === 'self' ? tagValue.tagLabel.label : tagValue.value,
      category: tagValue.tagLabel.include_self ? null : tagValue.tagLabel.label,
      items: items.map(item => {
        return {
          item_id: item.item_id,
          label: item.label,
          hw_type: item.hw_type,
          subsystem: item.subsystem,
          created_at: item.createdAt,
          updated_at: item.updatedAt
        }
      })
    }
  }

  async getTagsForItem(item_id: string) {
    const items = await TagWrapper.getFullItemsForItemIds([item_id]);
    if (!items.length) {
      throw new XormonException(`item_id ${item_id} does not exist`, HttpStatus.NOT_FOUND);
    }
    const item = items[0];
    const rows = await this.listTagValueItemsByItem(item_id);
    const tagInfo = await TagWrapper.getTagInfo();
    const tags = [];
    for (const row of rows) {
      const info = tagInfo[row.tag_value_id];
      if (!info) {
        continue;
      }
      tags.push({
        tag_id: row.tag_value_id,
        label: info.label,
        category: info.category || null,
      });
    }
    tags.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    return {
      item_id: item.item_id,
      label: item.label,
      hw_type: item.hw_type,
      subsystem: item.subsystem,
      tags,
    };
  }


  async createTag(body, user_id) {
    // Create only category
    if (!body.label && body.category_label) {
      return await this.saveTag(body.category_label, user_id);
    } else {
      // Create tag with category
      if (body.label && body.category_label) {
        const tagCategory = await this.tagRepository.findOne({
          where: {
            label: body.category_label,
            include_self: false
          }
        })
        if (tagCategory) {
          return await this.saveTagValue(body.label, tagCategory.tag_id, user_id);
        } else {
          throw new XormonException(`Category with label ${body.category_label} does not exists`, HttpStatus.BAD_REQUEST);
        }
      }
      // Create simple tag with no category
      if (!body.category_label && body.label) {
        const tag = this.tagRepository.create({label: body.label, user_id: user_id, include_self: true});
        const result = await this.tagRepository.save(tag);
        return await this.saveTagValue("self", result.tag_id, user_id);
      }
    }
  }

  async createCategory(body, user_id) {
    const categoryLabel = body.category_label;
    if (categoryLabel) {
      return await this.saveTag(body.category_label, user_id);
    }
  }

  async deleteTag(tagValueId, userId, request) {
    const tagValue = await this.tagValueRepository.findOne({
      relations: {
        tagLabel: true
      },
      where: {
        tag_value_id: tagValueId,
      }
    })
    if (!tagValue) {
      throw new XormonException(`tag with id ${tagValueId} does not exists`, HttpStatus.NOT_FOUND);
    }
    if (tagValue.value === 'self') {
      Audit.log(request, auditEventId.TAG_DELETE, tagValue.tagLabel.label, userId.user_id);
    } else {
      Audit.log(request, auditEventId.TAG_UNDER_CATEGORY_DELETE, `${tagValue.value}: ${tagValue.tagLabel.label}`, userId.user_id);
    }

    await this.deleteRuleItemGroupsForTagValues([tagValueId]);

    return await this.tagValueRepository.delete({
      tag_value_id: tagValueId
    })
  }

  async deleteCategory(category_id, request, user) {
    const tagCategory = await this.tagRepository.findOne({
      where: {
        tag_id: category_id
      }
    })
    await this.deleteRuleItemGroupsForTag(category_id);
    const deleted = await this.tagRepository.delete({
        tag_id: category_id
    })
    if (deleted.affected > 0) {
      Audit.log(request, auditEventId.TAG_CATEGORY_DELETE, tagCategory.label)
    }
    return deleted;
  }

  async createItems(body, tagId, user, request) {
    const itemIdsWithoutDuplicates : string[] = Array.from(new Set(body.item_ids));
    const tag = await this.tagValueRepository.findOne({
      where: {
        tag_value_id: tagId
      },
      relations: {
        tagLabel: true
      }
    })
    const savedItems = await this.saveTagValueItems(itemIdsWithoutDuplicates, tagId);
    if (savedItems.items_ids.length > 0) {
      if (tag.value === 'self') {
        Audit.log(request, auditEventId.TAG_EDIT, tag.tagLabel.label, user.user_id);
      } else {
        Audit.log(request, auditEventId.TAG_UNDER_CATEGORY_EDIT, `${tag.tagLabel.label}: ${tag.value}`, user.user_id)
      }
    }
    return savedItems;
  }

  async deleteItemsFromTag(body, tagId, request, user) {
    try {
      const tag = await this.tagValueRepository.findOne({
      where: {
        tag_value_id: tagId
      },
      relations: {
        tagLabel: true
      }
    })

      const deleted = await this.tagValueItemRepository.delete({
        item_id: In(body.item_ids),
        tag_value_id: tagId
      })
      if (deleted.affected > 0) {
        if (tag.value === 'self') {
        Audit.log(request, auditEventId.TAG_DELETE, tag.tagLabel.label, user.user_id);
      } else {
        Audit.log(request, auditEventId.TAG_UNDER_CATEGORY_DELETE, `${tag.tagLabel.label}: ${tag.value}`, user.user_id)
      }
      }
      return deleted;
    } catch (error) {
      throw new XormonException(`Could not delete items from tag with id ${tagId}`, HttpStatus.BAD_REQUEST);
    }
  }

  async canDelete(user, tag) {
    const itemIds = (tag.tag_value_id !== undefined)
        ? await this.getItemIdsForTagValueId(tag.tag_value_id)
        : await this.getItemIdsForTagId(tag.tag_id);
    // console.dir({
    //   can: "Delete",
    //   tag,
    //   itemIds,
    // },{
    //   depth: null,
    // });
    return ((await ACLCheck.partition(user.groups.map(group => group.group_id), itemIds)).managed.length === itemIds.length);
  }
}
