import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Tag } from '@xormon/entity/tag.entity';
import { TagValue } from '@xormon/entity/tagValue.entity';
import { TagValueItem } from '@xormon/entity/tagValueItem.entity';
import { XormonException } from '@xormon/exception/xormon.exception';
import { Repository, ILike, createQueryBuilder, In } from 'typeorm';
import { TagWrapper } from './TagWrapper';
import { TagCategoriesResponseDTO, TagResponseDTO } from '@xormon/common/tag.dto';
import { Not } from "typeorm"
import { ItemsResponseDTO } from '@xormon/common/architecture.dto';
import { getDataSource } from "@xormon/config/dataSource";
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { request } from "http";
import { AuditEvent, auditEventId } from '@xormon/entity/auditEvent.entity';
import { Audit } from '@xormon/service/configuration/Audit';

@Injectable()
export class TagService {
  constructor(
    @InjectRepository(Tag) private tagRepository: Repository<Tag>,
    @InjectRepository(TagValue) private tagValueRepository: Repository<TagValue>,
    @InjectRepository(TagValueItem) private tagValueItemRepository: Repository<TagValueItem>,

  ) { }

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

  async getItemsForTagValueId(tag_value_id: string) {
    const tagValueItems = await this.tagValueItemRepository.find({ where: { tag_value_id: tag_value_id } });
    const item_ids = tagValueItems.map(tagValueItem => tagValueItem.item_id);
    if (item_ids.length === 0) {
      return [];
    }

    return await TagWrapper.getFullItemsForItemIds(item_ids);
  }

  async getFilteredItemsForTagValueId(tag_value_id: string, hw_type: string, subsystem: string, class_name: string) {
    const tagValueItems = await this.tagValueItemRepository.find({ where: { tag_value_id: tag_value_id } });
    const item_ids = tagValueItems.map(tagValueItem => tagValueItem.item_id);

    if (item_ids.length === 0) {
      return [];
    }

    return await TagWrapper.getFilteredItemsForItemIds(item_ids, hw_type, subsystem, class_name);
  }

  async getItemsForTagId(tag_id: string) {
    // first find self of the tag_id, get the tag_value_id then for it find all items
    const tagValue = await this.tagValueRepository.findOne({ where: { tag_id: tag_id, value: "self" } });
    if (!tagValue) {
      return [];
    }
    return await this.getItemsForTagValueId(tagValue.tag_value_id);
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
    // delete already present items for a given tag value id, add new items
    await this.tagValueItemRepository.delete({ tag_value_id: tag_value_id });
    const tags = await this.tagValueItemRepository.save(item_ids.map(item_id => {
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
    await this.tagRepository.delete({ label: label });
    return tagToDelete;
  }
  async deleteTagById(tag_id: string) {
    const tagToDelete = await this.findTagById(tag_id);
    if (!tagToDelete) {
      throw new XormonException(`Tag with id ${tag_id} does not exist`, HttpStatus.BAD_REQUEST)
    }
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
    await this.tagValueRepository.delete({ value: value, tag_id: tag.tag_id });
    return tagValueToDelete;
  }

  async deleteTagValueById(value: string, tag_id: string) {
    const tagValueToDelete = await this.tagValueRepository.findOne({ where: { value: value, tag_id: tag_id } });
    if (!tagValueToDelete) {
      throw new XormonException(`TagValue with value ${value} does not exist`, HttpStatus.BAD_REQUEST)
    }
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

  /* async getAllTags() {
    return await this.tagValueRepository.createQueryBuilder('tv')
        .innerJoinAndSelect('tv.tagLabel', 'tags')
        .select([
            'tv.tag_value_id AS tag_id',
            'CASE WHEN tv.value = :value THEN tags.label ELSE tv.value END AS label',
            'tv.createdAt AS created_at',
            'tv.updatedAt AS updated_at'
        ])
        .setParameter('value', 'self')
        .getRawMany();
  } */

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

 /*  async getTagsItemsByTagId(tag_value_id) {

    const test = await this.tagValueRepository.find({
      where: {

      },
      relations: {
        tagLabel: true,
        tag_items: true
      }
    })
    console.log(JSON.stringify(test))


    const foundTag = await this.tagRepository.findOne({
      where: {
        tag_id: tag_value_id,
        include_self: true
      }
    })
    if (foundTag) {
      const tag_id = await this.tagValueRepository.findOne({
        where: {
          tag_id: foundTag.tag_id
        }
      })
      const tagsItems = await this.tagValueItemRepository.find({
        where: {
          tag_value_id: tag_id.tag_value_id
        },
        relations: {
          _item: true
        }
      })
      return {
        tag_id: tag_value_id,
        label: foundTag.label,
        items: tagsItems.map(item => {
          return {
            item_id: item._item.item_id,
            label: item._item.label,
            hw_type: item._item.hw_type,
            subsystem: item._item.subsystem,
            created_at: item._item.createdAt,
            updated_at: item._item.updatedAt
          }
        })
      }
    }

    const tag = await this.tagValueRepository.findOne({
      where: {
        tag_value_id: tag_value_id
      }
    })
    if (tag) {
      const items = await this.tagValueItemRepository.find({
        where: {
          tag_value_id: tag_value_id
        },
        relations: {
          _item: true
        }
      })
      return {
        tag_id: items[0].tag_value_id,
        label: tag.value,
        items: items.map(item => {
          return {
            item_id: item._item.item_id,
            label: item._item.label,
            hw_type: item._item.hw_type,
            subsystem: item._item.subsystem,
            created_at: item._item.createdAt,
            updated_at: item._item.updatedAt
          }
        })
      }
    } else {
      return [];
    }
  } */

  async getTagsItemsByTagId(tag_value_id) {
    const tagItems = await this.tagValueRepository.findOne({
      where: {
        tag_value_id: tag_value_id
      },
      relations: {
        tagLabel: true,
        tag_items: {
          _item: true
        }
      }
    })

    if (tagItems) {
      return {
        tag_id: tagItems.tag_value_id,
        label: tagItems.value === 'self' ? tagItems.tagLabel.label : tagItems.value,
        category: tagItems.tagLabel.include_self ? null : tagItems.tagLabel.label,
        items: tagItems.tag_items.map(tagItem => {
          return {
            item_id: tagItem._item.item_id,
            label: tagItem._item.label,
            hw_type: tagItem._item.hw_type,
            subsystem: tagItem._item.subsystem,
            created_at: tagItem._item.createdAt,
            updated_at: tagItem._item.updatedAt
          }
        })
      }
    } else {
      throw new XormonException(`tag_id ${tag_value_id} does not exist`, HttpStatus.NOT_FOUND)
    }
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

  /* async deleteTag(tag_id) {
    const tagValue = await this.tagValueRepository.findOne({
      where: {
        tag_value_id: tag_id,
      }
    })

    if (!tagValue) {
      throw new XormonException(`tag with id ${tag_id} does not exists`, HttpStatus.NOT_FOUND);
    }

    if (tagValue.value === 'self') {
      return await this.tagRepository.delete({
        tag_id: tagValue.tag_id
      })
    }
    return await this.tagValueRepository.delete({
      tag_value_id:  tag_id
    })
  } */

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
    const deleted = await this.tagRepository.delete({
        tag_id: category_id
    })
    if (deleted.affected > 0) {
      Audit.log(request, auditEventId.TAG_CATEGORY_DELETE, tagCategory.label)
    }
    return deleted;
  }

  /* async createItems(body, tag_id, user_id) {
    const itemIdsWithoutDuplicates : string[] = Array.from(new Set(body.item_ids));
    const items = await TagWrapper.getFullItemsForItemIds(itemIdsWithoutDuplicates);
    // without category
    let tagValueId = await this.findTagValueById(tag_id, 'self');
    if (tagValueId) {
      await this.saveTagValueItems(itemIdsWithoutDuplicates, tagValueId.tag_value_id);
      const result = await this.listTagValueItemsByValueId(tagValueId.tag_value_id);
      return result;
    }
    // with category
    tagValueId = await this.tagValueRepository.findOne({
      where: {
        tag_value_id: tag_id
      }
    })
    if (tagValueId) {
      await this.saveTagValueItems(itemIdsWithoutDuplicates, tag_id);
      const result = await this.listTagValueItemsByValueId(tag_id);
      return result;
    }
  } */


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
}
