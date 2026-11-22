import { Body, Controller, Delete, Get, HttpStatus, Param, Post, Put, Query, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import { Request } from 'express';
import { TagService } from './tag.service';
import { XormonException } from '@xormon/exception/xormon.exception';
import { ApiBearerAuth, ApiParam, ApiQuery, ApiTags, ApiBody } from '@nestjs/swagger';
import { User } from '../users/User';

import { TagValue } from '@entity/tagValue.entity';
import { TagValueItem } from '@entity/tagValueItem.entity';
import { TagValueResponseDTO, TagValuesResponseDTO } from '@dto/tagValue.dto';
import { TagValueItemIds, TagValueItemResponseDTO, TagValueItemsResponseDTO } from '@dto/tagValueItem.dto';
import { TagIdItemIds, TagResponseDTO, TagsResponseDTO, TagsWithValueIndicatorResponseDTO } from '@dto/tag.dto';
import { TagInterceptor } from '@xormon/interceptor/tag.interceptor';
import { DeviceManagerModifyGuard } from '@xormon/guard/deviceManagerModify.guard';
import { ItemsResponseDTO } from '@dto/architecture.dto';
import { Api } from '@dto/apisResponse.dto';
import { Audit } from '@xormon/service/configuration/Audit';
import { auditEventId } from '@entity/auditEvent.entity';
import { MetricsBodyDTO } from '@xormon/dto/metricsBody.dto';

import { ACLCheck } from '@xormon/service/acl/ACLCheck';

@ApiTags('Tags')
@ApiBearerAuth()
@Controller('api/tag')
@UseGuards(DeviceManagerModifyGuard)
export class TagController {

    constructor(private readonly tagService: TagService) { }

    @Get('/v1')
    @UseInterceptors(TagInterceptor)
    async listAllTags(@Req() request: Request): Promise<TagsWithValueIndicatorResponseDTO> {

        const result = await this.tagService.listAllTags();

        const resultWithIndicators = await Promise.all(
            result.map(async (tag) => {
            const values = await this.tagService.listTagValuesByTagId(tag.tag_id);
            return {
                ...tag,
                has_values: values.length > 0,
            };
        })
        );

        return {
            statusCode: HttpStatus.OK,
            message: 'List of all existing tags (with has_values) property',
            data: resultWithIndicators,
        };
    }

    @Get('/v1/all')
    async listAllTagsWIthCategories(@Req() request: Request): Promise<TagsResponseDTO> {

        return {
            statusCode: HttpStatus.OK,
            data: await this.tagService.getAllTags()
          }
    }

    @Get('/v1/values')
    async listAllTagValues(@Req() request: Request): Promise<TagValuesResponseDTO> {

        const result = await this.tagService.listAllTagValues();
        return {
            statusCode: HttpStatus.OK,
            message: 'List of all existing tag:value pairs',
            data: result,
        };
    }

    @Get('/v1/values/items')
    @UseInterceptors(TagInterceptor)
    async listAllTagValueItems(@Req() request: Request): Promise<TagValueItemsResponseDTO> {

        const result = await this.tagService.listAllTagValueItems();
        return {
            statusCode: HttpStatus.OK,
            message: 'List of all existing tag:value pairings linked to (object) items',
            data: result,
        };
    }

    @Get('/v1/values/:tag_id')
    @ApiParam({ name: 'tag_id', required: true })
    async listTagValuesByTag(@Req() request: Request, @Param('tag_id') tag_id: string): Promise<TagValuesResponseDTO> {

        const result = await this.tagService.listTagValuesByTagId(tag_id);
        return {
            statusCode: HttpStatus.OK,
            message: 'List of all existing tag:value pairings for tag_id: ' + tag_id,
            data: result,
        };
    }


    @Get('/v1/values/items/:item_id')
    @ApiParam({ name: 'item_id', required: true })
    @UseInterceptors(TagInterceptor)
    async listTagValueItemsByItem(@Req() request: Request, @Param('item_id') item_id: string): Promise<TagValueItemsResponseDTO> {

        const result = await this.tagService.listTagValueItemsByItem(item_id);
        return {
            statusCode: HttpStatus.OK,
            message: 'List of all existing tag:value pairings linked to item_id: ' + item_id,
            data: result,
        };
    }


    @Get('/v1/label/')
    @ApiBody({ schema: { type: 'object', properties: { label: { type: 'string' } } }, required: true })
    async getTag(@Req() request: Request, @Body() body: any): Promise<TagResponseDTO> {
        const user = await User.getUserByRequest(request);
        if (!body.label) {
            throw new XormonException('Missing tag label.', HttpStatus.BAD_REQUEST);
        }

        const result = await this.tagService.findTagByName(body.label);
        return {
            statusCode: HttpStatus.OK,
            message: 'Created tag: ' + body.label,
            data: result,
        };
    }


    @Get('/v1/label/id/')
    @ApiQuery({ name: 'tag_id', required: true })
    async getTagById(@Req() request: Request, @Query('tag_id') tag_id: string): Promise<TagResponseDTO> {
        const user = await User.getUserByRequest(request);
        if (!tag_id) {
            throw new XormonException('Missing tag_id.', HttpStatus.BAD_REQUEST);
        }

        const result = await this.tagService.findTagById(tag_id);
        return {
            statusCode: HttpStatus.OK,
            message: 'Created tag: ' + result.label,
            data: result,
        };
    }


    @Get('/v1/value/name/')
    @ApiQuery({ name: 'tag_label', required: true })
    @ApiQuery({ name: 'ci', required: false })
    @UseInterceptors(TagInterceptor)
    async getTagValuesByName(@Req() request: Request, @Query('tag_label') tag_label: string, @Query('ci') ci?:boolean): Promise<TagValuesResponseDTO> {
        const user = await User.getUserByRequest(request);
        if (!tag_label) {
            throw new XormonException('Missing tag_label.', HttpStatus.BAD_REQUEST);
        }

        const result = await this.tagService.findTagValuesByLabel(tag_label, ci);
        return {
            statusCode: HttpStatus.OK,
            message: 'Values for tag: ' + tag_label,
            data: result,
        };
    }

    // get all items for a given tag label (self)
    @Get('/v1/items/tag_label/')
    @ApiQuery({ name: 'tag_label', required: true })
    @UseInterceptors(TagInterceptor)
    async getItemsForTag(@Req() request: Request, @Query('tag_label') tag_label: string): Promise<ItemsResponseDTO> {
        const user = await User.getUserByRequest(request);
        if (!tag_label) {
            throw new XormonException('Missing tag_label.', HttpStatus.BAD_REQUEST);
        }

        const result = await this.tagService.getItemsForTag(tag_label);
        return {
            statusCode: HttpStatus.OK,
            message: 'Items for tag: ' + tag_label,
            data: result,
        };
    }

    // get all items for a given tag id (self)
    @Get('/v1/items/tag_id/')
    @ApiQuery({ name: 'tag_id', required: true })
    @UseInterceptors(TagInterceptor)
    async getItemsForTagId(@Req() request: Request, @Query('tag_id') tag_id: string): Promise<ItemsResponseDTO> {
        const user = await User.getUserByRequest(request);
        if (!tag_id) {
            throw new XormonException('Missing tag_id.', HttpStatus.BAD_REQUEST);
        }

        const result = await this.tagService.getItemsForTagId(tag_id);
        return {
            statusCode: HttpStatus.OK,
            message: 'Items for tag id: ' + tag_id,
            data: result,
        };
    }

    // get all items for a given tag value id
    @Get('/v1/items/tag_value_id/')
    @ApiQuery({ name: 'tag_value_id', required: true })
    @ApiQuery({ name: 'hw_type', required: false })
    @ApiQuery({ name: 'subsystem', required: false })
    @ApiQuery({ name: 'class_name', required: false })
    @UseInterceptors(TagInterceptor)
    async getItemsForTagValueId(
    @Req() request: Request,
    @Query('tag_value_id') tag_value_id: string,
    @Query('hw_type') hw_type?: string,
    @Query('subsystem') subsystem?: string,
    @Query('class_name') class_name?: string,
    ): Promise<ItemsResponseDTO> {
        const user = await User.getUserByRequest(request);
        if (!tag_value_id) {
            throw new XormonException('Missing tag_value_id.', HttpStatus.BAD_REQUEST);
        }

        if (!hw_type && !subsystem && !class_name) {


            const result = await this.tagService.getItemsForTagValueId(tag_value_id);
            return {
                statusCode: HttpStatus.OK,
                message: 'Items for tag value id: ' + tag_value_id,
                data: result,
            };

        } else {

                const result = await this.tagService.getFilteredItemsForTagValueId(tag_value_id, hw_type, subsystem, class_name);
                return {
                    statusCode: HttpStatus.OK,
                    message: 'Filtered items for tag value id: ' + tag_value_id,
                    data: result,
                };
        }


    }

    @Post('/v1/label/')
    @ApiBody({ schema: { type: 'object', properties: { label: { type: 'string' }, include_self: { type: 'boolean' } } }, required: true })
    async saveTag(@Req() request: Request, @Body() body: any): Promise<TagResponseDTO> {
        const user = await User.getUserByRequest(request);
        if (!body.label) {
            throw new XormonException('Missing tag label.', HttpStatus.BAD_REQUEST);
        }

        const result = await this.tagService.saveTag(body.label, user.user_id, body.include_self);

        if (body.include_self) {
            await this.tagService.saveTagValue("self", result.tag_id, user.user_id);
            Audit.log(request, auditEventId.TAG_ADD, body.label, user.user_id);
        } else {
            Audit.log(request, auditEventId.TAG_CATEGORY_ADD, body.label, user.user_id);
        }

        return {
            statusCode: HttpStatus.OK,
            message: 'Created tag: ' + body.label + ' by user: ' + user.username,
            data: result,
        };
    }

    // delete by name
    @Delete('/v1/label/')
    @ApiBody({ schema: { type: 'object', properties: { label: { type: 'string' } } }, required: true })
    async deleteTagByName(@Req() request: Request, @Body() body: any): Promise<TagResponseDTO> {
        const user = await User.getUserByRequest(request, true);

        if (!body.label) {
            throw new XormonException('Missing tag label.', HttpStatus.BAD_REQUEST);
        }

        const tagObject = await this.tagService.findTagByName(body.label);
        if (!await this.tagService.canDelete(user, tagObject)) {
            throw new XormonException("Tag points to non-managed items.", HttpStatus.FORBIDDEN);
        }

        const result = await this.tagService.deleteTagByName(body.label);

        if (result) {
            if (tagObject.include_self) {
                Audit.log(request, auditEventId.TAG_DELETE, body.label, user.user_id);
            } else {
                Audit.log(request, auditEventId.TAG_CATEGORY_DELETE, body.label, user.user_id);
            }
        }

        return {
            statusCode: HttpStatus.OK,
            message: 'Deleted tag: ' + body.label + ' by user: ' + user.username,
            data: result,
        };
    }

    // update by name, and/or change inclusion
    @Put('/v1/label/')
    @ApiBody({ schema: { type: 'object',
        properties:
            {
            old_label: { type: 'string' },
            new_label: { type: 'string' },
            include_self: { type: 'boolean' }
         } },
        required: true })
    async updateTag(@Req() request: Request, @Body() body?: any): Promise<TagResponseDTO> {
        const user = await User.getUserByRequest(request);

        if (!body.old_label || !body.new_label) {
            throw new XormonException('Missing old_label or new_label.', HttpStatus.BAD_REQUEST);
        }

        const tag = await this.tagService.findTagByName(body.old_label);
        const currentIncludeSelf = tag.include_self;

        await (currentIncludeSelf && !body.include_self
            ? this.tagService.deleteTagValueByName('self', body.old_label)
            : !currentIncludeSelf && body.include_self
                ? this.tagService.saveTagValue('self', tag.tag_id, user.user_id)
                : Promise.resolve());


        await this.tagService.updateTag(body.old_label, body.new_label, body.include_self, user.user_id);

        const result = await this.tagService.findTagByName(body.new_label);
        if (!result) {
            throw new XormonException('Saving tag by ' + body.new_label + ' failed', HttpStatus.BAD_REQUEST);
        }

       /*  if (body.old_label !== body.new_label) {
            Audit.log(request, auditEventId.TAG_EDIT, body.new_label, user.user_id);
        } */
        if (body.include_self) {
            Audit.log(request, auditEventId.TAG_EDIT, body.new_label, user.user_id);
        } else {
            Audit.log(request, auditEventId.TAG_CATEGORY_EDIT, body.new_label, user.user_id);
        }

        return {
            statusCode: HttpStatus.OK,
            message: 'Updated tag: ' + body.old_label + ' to ' + body.new_label + ' by user: ' + user.username,
            data: result,
        };

    }

    // delete by id
    @Delete('/v1/label/id/')
    @ApiBody({ schema: { type: 'object', properties: { tag_id: { type: 'string' } } }, required: true })
    async deleteTag(@Req() request: Request, @Body() body?: any): Promise<TagResponseDTO> {
        const user = await User.getUserByRequest(request);
        if (!body.tag_id) {
            throw new XormonException('Missing tag_id.', HttpStatus.BAD_REQUEST);
        }

        const result = await this.tagService.deleteTagById(body.tag_id);
        return {
            statusCode: HttpStatus.OK,
            message: 'Deleted tag with id: ' + body.tag_id + ' by user: ' + user.username,
            data: result,
        };
    }

    @Post('/v1/value/name/')
    @ApiBody({ schema: { type: 'object', properties: { value: { type: 'string' }, label: { type: 'string' } } }, required: true })
    async saveTagValueByName(@Req() request: Request, @Body() body: any): Promise<TagValueResponseDTO> {
        const user = await User.getUserByRequest(request);
        const reservedValues = new Set(['self', 'all']);

        if (!body.value || !body.label) {
            throw new XormonException('Missing tag value or label.', HttpStatus.BAD_REQUEST);
        }

        if (reservedValues.has(body.value.toLowerCase())) {
            throw new XormonException(`Tag value "${body.value}" is reserved.`, HttpStatus.BAD_REQUEST);
        }

        const existing = await this.tagService.findTagValueByLabel(body.label, body.value);
        if (existing) {
            return {
                statusCode: HttpStatus.CONFLICT,
                message: 'pairing: ' + body.value + ' for tag_label: ' + body.label + ' already exists',
                data: existing,
            };
        }

        const result = await this.tagService.saveTagValueByName(body.value, body.label, user.user_id);

        if (result) {
            Audit.log(request, auditEventId.TAG_UNDER_CATEGORY_ADD, `${body.label}: ${body.value}`, user.user_id);
        }

        return {
            statusCode: HttpStatus.OK,
            message: 'Created a pairing: ' + body.value + ' with tag_label: ' + body.label + ' by user: ' + user.username,
            data: result,
        };
    }

    @Post('/v1/value/id')
    @ApiBody({ schema: { type: 'object', properties: { value: { type: 'string' }, tag_id: { type: 'string' } } }, required: true })
    async saveTagValueById(@Req() request: Request, @Body() body: any): Promise<TagValueResponseDTO> {
        const user = await User.getUserByRequest(request);
        if (!body.value) {
            throw new XormonException('Missing tag value.', HttpStatus.BAD_REQUEST);
        }

        if (!body.tag_id) {
            throw new XormonException('Missing tag_id.', HttpStatus.BAD_REQUEST);
        }

        if (body.value === 'self') {
            throw new XormonException('Tag value "self" is reserved.', HttpStatus.BAD_REQUEST);
        }

        const existing = await this.tagService.findTagValueById(body.tag_id, body.value);
        if (existing) {
            return {
                statusCode: HttpStatus.CONFLICT,
                message: 'pairing ' + 'with this tag and value: ' + body.value + ' already exists',
                data: existing,
            };
        }


        const result = await this.tagService.saveTagValue(body.value, body.tag_id, user.user_id);
        const tag = await this.tagService.findTagById(body.tag_id);
        return {
            statusCode: HttpStatus.OK,
            message: 'Created a pairing: ' + tag.label + ':' + body.value + ' by user: ' + user.username,
            data: result,
        };
    }

    @Put('/v1/value/name/')
    @ApiBody({ schema: { type: 'object', properties: { old_value: { type: 'string' }, new_value: { type: 'string' }, label: { type: 'string' } } }, required: true })
    async updateTagValueByName(@Req() request: Request, @Body() body: any): Promise<TagValueResponseDTO> {
        const user = await User.getUserByRequest(request);
        const reservedValues = new Set(['self', 'all']);

        if (!body.old_value || !body.new_value || !body.label) {
            throw new XormonException('Missing old value, new value, or label.', HttpStatus.BAD_REQUEST);
        }

        if (reservedValues.has(body.new_value.toLowerCase())) {
            throw new XormonException(`Tag value "${body.new_value}" is reserved.`, HttpStatus.BAD_REQUEST);
        }

        await this.tagService.updateTagValueByName(body.old_value, body.new_value, body.label, user.user_id);
        const result = await this.tagService.findTagValueByLabel(body.label, body.new_value);
        if (result) {
            Audit.log(request, auditEventId.TAG_UNDER_CATEGORY_EDIT, `${body.label}: ${body.new_value}`, user.user_id);
        }
        return {
            statusCode: HttpStatus.OK,
            message: 'Updated pairing: ' + body.old_value + ' to ' + body.new_value + ' for tag label: ' + body.label + ' by user: ' + user.username,
            data: result,
        };
    }

    @Put('/v1/value/id/')
    @ApiBody({ schema: { type: 'object', properties: { old_value: { type: 'string' }, new_value: { type: 'string' }, tag_id: { type: 'string' } } }, required: true })
    async updateTagValueById(@Req() request: Request, @Body() body: any): Promise<TagValueResponseDTO> {
        const user = await User.getUserByRequest(request);
        if (!body.old_value || !body.new_value || !body.tag_id) {
            throw new XormonException('Missing old value, new value, or tag_id.', HttpStatus.BAD_REQUEST);
        }

        if (body.new_value === 'self') {
            throw new XormonException('Tag value "self" is reserved.', HttpStatus.BAD_REQUEST);
        }

        await this.tagService.updateTagValueById(body.old_value, body.new_value, body.tag_id, user.user_id);
        const result = await this.tagService.findTagValueById(body.tag_id, body.new_value);
        return {
            statusCode: HttpStatus.OK,
            message: 'Updated pairing: ' + 'from value' + body.old_value + ' to ' + body.new_value + ' by user: ' + user.username,
            data: result,
        };
    }


    // create a value:item pairing by item_id and tag_value_id
    @Post('/v1/value/item/')
    @ApiBody({ schema: { type: 'object', properties: { item_id: { type: 'string' }, tag_value_id: { type: 'string' } } }, required: true })
    async saveTagValueItem(@Req() request: Request, @Body() body: any): Promise<TagValueItemResponseDTO> {
        const user = await User.getUserByRequest(request);
        if (!body.item_id || !body.tag_value_id) {
            throw new XormonException('Missing item_id or tag_value_id.', HttpStatus.BAD_REQUEST);
        }

        const result = await this.tagService.saveTagValueItem(body.item_id, body.tag_value_id);
        return {
            statusCode: HttpStatus.OK,
            message: 'Assigned a pairing by user: ' + user.username,
            data: result,
        };
    }

    // delete the value:item pairing by item_id and tag_value_id
    @Delete('/v1/value/item/')
    @ApiBody({ schema: { type: 'object', properties: { item_id: { type: 'string' }, tag_value_id: { type: 'string' } } }, required: true })
    async deleteTagValueItem(@Req() request: Request, @Body() body: any): Promise<TagValueItemResponseDTO> {
        const user = await User.getUserByRequest(request);
        if (!body.item_id || !body.tag_value_id) {
            throw new XormonException('Missing item_id or tag_value_id.', HttpStatus.BAD_REQUEST);
        }

        const result = await this.tagService.deleteTagValueItem(body.item_id, body.tag_value_id);
        return {
            statusCode: HttpStatus.OK,
            message: 'Removed a pairing by user: ' + user.username,
            data: result,
        };
    }


    // add value:item pairings by array of item_ids and tag_value_id if not already present
    @Put('/v1/value/items/')
    @ApiBody({ type: TagValueItemIds })
    async updateTagValueItems(@Req() request: Request, @Body() body: any): Promise<TagValueItemsResponseDTO> {
        const user = await User.getUserByRequest(request);
        if (!body.item_ids || !body.tag_value_id) {
            throw new XormonException('Missing item_ids or tag_value_id.', HttpStatus.BAD_REQUEST);
        }

        await this.tagService.updateTagValueItems(body.item_ids, body.tag_value_id);

        const result = await this.tagService.listTagValueItemsByValueId(body.tag_value_id);
        return {
            statusCode: HttpStatus.OK,
            message: 'Assigned a pairing to multiple items',
            data: result,
        };
    }

    // delete value:item pairings by array of item_ids and tag_value_id
    @Delete('/v1/value/items/')
    @ApiBody({ type: TagValueItemIds })
    async deleteTagValueItems(@Req() request: Request, @Body() body: any): Promise<TagValueItemsResponseDTO> {
        const user = await User.getUserByRequest(request);
        if (!body.item_ids || !body.tag_value_id) {
            throw new XormonException('Missing item_ids or tag_value_id.', HttpStatus.BAD_REQUEST);
        }

        await this.tagService.deleteTagValueItems(body.item_ids, body.tag_value_id);

        const result = await this.tagService.listTagValueItemsByValueId(body.tag_value_id);
        return {
            statusCode: HttpStatus.OK,
            message: 'Removed a pairing from multiple items',
            data: result,
        };
    }

    async getNewTagValueItemIdsWithACL(user, tag_value_id, item_ids) {
        const oldItemIds = await this.tagService.getItemIdsForTagValueId(tag_value_id);
        const partitioned = await ACLCheck.partition(user.groups.map(group => group.group_id), oldItemIds);
        const newItemIds = new Set(item_ids);

        // only check visible (denied will never be in body.item_ids)
        for (const itemId of partitioned.visible) {
            if (!newItemIds.has(itemId)) {
                throw new XormonException("Attempt to remove unmanaged items", HttpStatus.FORBIDDEN);
            }
        }

        // include denied items that the user cannot see, so they don't get deleted
        const newItemIdsToSave = [...new Set([...item_ids, ...partitioned.denied])];

        return newItemIdsToSave;
    }

    // delete already present items for a given tag value id, then add the new array of item_ids
    @Post('/v1/value/items/')
    @ApiBody({ type: TagValueItemIds })
    async saveTagValueItems(@Req() request: Request, @Body() body: any): Promise<TagValueItemsResponseDTO> {
        const user = await User.getUserByRequest(request, true);
        if (!body.item_ids || !body.tag_value_id) {
            throw new XormonException('Missing item_ids or tag_value_id.', HttpStatus.BAD_REQUEST);
        }

        const itemIdsToSave = await this.getNewTagValueItemIdsWithACL(user, body.tag_value_id, body.item_ids);

        await this.tagService.saveTagValueItems(itemIdsToSave, body.tag_value_id);

        const result = await this.tagService.listTagValueItemsByValueId(body.tag_value_id);

        /* const compareItems = oldItemsIds.length === body.item_ids.length &&
                             oldItemsIds.every(v => body.item_ids.includes(v));

        if (!compareItems) {
            const tagValueValue = (await this.tagService.getTagValueValueByTagValueId(body.tag_value_id)).value
            Audit.log(request, auditEventId.TAG_EDIT, tagValueValue , user.user_id);
        } */

        return {
            statusCode: HttpStatus.OK,
            message: 'Assigned a pairing to multiple items',
            data: result,
        };
    }

    @Put('/v1/value/items/tag_id')
    @ApiBody({ type: TagIdItemIds })
    async updateTagValueItemsByTagId(@Req() request: Request, @Body() body: any): Promise<TagValueItemsResponseDTO> {
        // do the same thing as in @Put('/v1/value/items/') but first get the tag_value_id by tag_id and value 'self'
        const user = await User.getUserByRequest(request);
        if (!body.item_ids || !body.tag_id) {
            throw new XormonException('Missing item_ids or tag_id.', HttpStatus.BAD_REQUEST);
        }

        const tagValue = await this.tagService.findTagValueById(body.tag_id, 'self');
        if (!tagValue) {
            throw new XormonException('This tag cannot be assigned to items (missing value self)', HttpStatus.BAD_REQUEST);
        }

        await this.tagService.saveTagValueItems(body.item_ids, tagValue.tag_value_id);

        const result = await this.tagService.listTagValueItemsByValueId(tagValue.tag_value_id);
        return {
            statusCode: HttpStatus.OK,
            message: 'Assigned a pairing for a label with multiple items',
            data: result,
        };
    }

    @Delete('/v1/value/items/tag_id')
    @ApiBody({ type: TagIdItemIds })
    async deleteTagValueItemsByTagId(@Req() request: Request, @Body() body: any): Promise<TagValueItemsResponseDTO> {
        // do the same thing as in @Delete('/v1/value/items/') but first get the tag_value_id by tag_id and value 'self'
        const user = await User.getUserByRequest(request);
        if (!body.item_ids || !body.tag_id) {
            throw new XormonException('Missing item_ids or tag_id.', HttpStatus.BAD_REQUEST);
        }

        const tagValue = await this.tagService.findTagValueById(body.tag_id, 'self');
        if (!tagValue) {
            throw new XormonException('This tag cannot be assigned to items (missing value self)', HttpStatus.BAD_REQUEST);
        }

        await this.tagService.deleteTagValueItems(body.item_ids, tagValue.tag_value_id);

        const result = await this.tagService.listTagValueItemsByValueId(tagValue.tag_value_id);
        return {
            statusCode: HttpStatus.OK,
            message: 'Removed a pairing from a label for multiple items',
            data: result,
        };
    }

    @Post('/v1/value/items/tag_id')
    @ApiBody({ type: TagIdItemIds })
    async saveTagValueItemsByTagId(@Req() request: Request, @Body() body: any): Promise<TagValueItemsResponseDTO> {
        // do the same thing as in @Post('/v1/value/items/') but first get the tag_value_id by tag_id and value 'self'
        const user = await User.getUserByRequest(request, true);
        if (!body.item_ids || !body.tag_id) {
            throw new XormonException('Missing item_ids or tag_id.', HttpStatus.BAD_REQUEST);
        }

        const tagValue = await this.tagService.findTagValueById(body.tag_id, 'self');
        if (!tagValue) {
            throw new XormonException('This tag cannot be assigned to items (missing value self)', HttpStatus.BAD_REQUEST);
        }

        const itemIdsToSave = await this.getNewTagValueItemIdsWithACL(user, tagValue.tag_value_id, body.item_ids);

        await this.tagService.saveTagValueItems(itemIdsToSave, tagValue.tag_value_id);

        const result = await this.tagService.listTagValueItemsByValueId(tagValue.tag_value_id);

        /* const tag = await this.tagService.findTagById(body.tag_id);
        Audit.log(request, auditEventId.TAG_EDIT, tag.label, user.user_id); */

        return {
            statusCode: HttpStatus.OK,
            message: 'Assigned a pairing for a label with multiple items',
            data: result,
        };
    }


    // delete all values from a given tag id
    @Delete('/v1/value/')
    @ApiBody({ schema: { type: 'object', properties: { tag_id: { type: 'string' } } }, required: true })
    async deleteTagValuesById(@Req() request: Request, @Body() body?: any): Promise<TagValuesResponseDTO> {
        const user = await User.getUserByRequest(request);
        if (!body.tag_id) {
            throw new XormonException('Missing tag_id.', HttpStatus.BAD_REQUEST);
        }

        const result = await this.tagService.deleteTagValuesById(body.tag_id);

        return {
            statusCode: HttpStatus.OK,
            message: 'Deleted all tag:value pairings from the tag',
            data: result,
        };
    }

    // delete all values from a given tag label
    @Delete('/v1/value/label/')
    @ApiBody({ schema: { type: 'object', properties: { tag_label: { type: 'string' } } }, required: true })
    async deleteTagValuesByLabel(@Req() request: Request, @Body() body?: any): Promise<TagValuesResponseDTO> {
        const user = await User.getUserByRequest(request);
        if (!body.tag_label) {
            throw new XormonException('Missing tag_label.', HttpStatus.BAD_REQUEST);
        }

        const result = await this.tagService.deleteTagValuesByLabel(body.tag_label);
        return {
            statusCode: HttpStatus.OK,
            message: 'Deleted all tag:value pairings for tag_label: ' + body.tag_label + ' by user: ' + user.username,
            data: result,
        };
    }

    // delete value from a given tag label
    @Delete('/v1/value/name/')
    @ApiBody({ schema: { type: 'object', properties: { value: { type: 'string' }, label: { type: 'string' } } }, required: true })
    async deleteTagValueByName(@Req() request: Request, @Body() body?: any): Promise<TagValueResponseDTO> {
        const user = await User.getUserByRequest(request);
        if (!body.value || !body.label) {
            throw new XormonException('Missing value or label.', HttpStatus.BAD_REQUEST);
        }

        const result = await this.tagService.deleteTagValueByName(body.value, body.label);
        return {
            statusCode: HttpStatus.OK,
            message: 'Deleted pairing: ' + body.value + ' for tag_label: ' + body.label + ' by user: ' + user.username,
            data: result,
        };
    }

    // delete value from a given tag id
    @Delete('/v1/value/id/')
    @ApiBody({ schema: { type: 'object', properties: { value: { type: 'string' }, tag_id: { type: 'string' } } }, required: true })
    async deleteTagValueById(@Req() request: Request, @Body() body?: any): Promise<TagValueResponseDTO> {
        const user = await User.getUserByRequest(request, true);
        if (!body.value || !body.tag_id) {
            throw new XormonException('Missing value or tag_id.', HttpStatus.BAD_REQUEST);
        }

        const tagValueObject = await this.tagService.findTagValueById(body.tag_id, body.value);
        if (!await this.tagService.canDelete(user, tagValueObject)) {
            throw new XormonException("Tag points to non-managed items.", HttpStatus.FORBIDDEN);
        }

        const result = await this.tagService.deleteTagValueById(body.value, body.tag_id);
        const tagCategory = await this.tagService.findTagById(body.tag_id);
        if (result) {
            Audit.log(request, auditEventId.TAG_UNDER_CATEGORY_DELETE, `${tagCategory.label}: ${body.value}`);
        }
        return {
            statusCode: HttpStatus.OK,
            message: 'Deleted pairing: ' + body.value + ' with a tag',
            data: result,
        };
    }

    // DYNAMIC TAG RULES

    // list dynamic rules of a tag_value
    @Get('/v1/value/rules/:tag_value_id')
    @ApiParam({ name: 'tag_value_id', required: true })
    async listTagValueRules(@Req() request: Request, @Param('tag_value_id') tag_value_id: string) {
        const result = await this.tagService.listTagValueRules(tag_value_id);
        return {
            statusCode: HttpStatus.OK,
            message: 'Dynamic rules for tag_value_id: ' + tag_value_id,
            data: result,
        };
    }

    // list dynamic rules of a tag (by tag_id, uses the 'self' value)
    @Get('/v1/value/rules/tag_id/:tag_id')
    @ApiParam({ name: 'tag_id', required: true })
    async listTagValueRulesByTagId(@Req() request: Request, @Param('tag_id') tag_id: string) {
        const result = await this.tagService.listTagValueRulesByTagId(tag_id);
        return {
            statusCode: HttpStatus.OK,
            message: 'Dynamic rules for tag_id: ' + tag_id,
            data: result,
        };
    }

    // create a dynamic rule for a tag_value (by tag_value_id)
    @Post('/v1/value/rule')
    @ApiBody({ schema: { type: 'object', properties: { tag_value_id: { type: 'string' }, class: { type: 'string' }, hw_type: { type: 'string' }, subsystem: { type: 'string' }, rule: { type: 'object' } } }, required: true })
    async saveTagValueRule(@Req() request: Request, @Body() body: any) {
        const user = await User.getUserByRequest(request);
        if (!body.tag_value_id || !body.rule || !body.class) {
            throw new XormonException('Missing tag_value_id, class or rule.', HttpStatus.BAD_REQUEST);
        }

        const result = await this.tagService.saveTagValueRule(body.tag_value_id, body.rule, body.class, body.hw_type, body.subsystem);
        return {
            statusCode: HttpStatus.OK,
            message: 'Created a dynamic rule for tag_value_id: ' + body.tag_value_id + ' by user: ' + user.username,
            data: result,
        };
    }

    // create a dynamic rule for a tag (by tag_id, uses the 'self' value)
    @Post('/v1/value/rule/tag_id')
    @ApiBody({ schema: { type: 'object', properties: { tag_id: { type: 'string' }, class: { type: 'string' }, hw_type: { type: 'string' }, subsystem: { type: 'string' }, rule: { type: 'object' } } }, required: true })
    async saveTagValueRuleByTagId(@Req() request: Request, @Body() body: any) {
        const user = await User.getUserByRequest(request);
        if (!body.tag_id || !body.rule || !body.class) {
            throw new XormonException('Missing tag_id, class or rule.', HttpStatus.BAD_REQUEST);
        }

        const result = await this.tagService.saveTagValueRuleByTagId(body.tag_id, body.rule, body.class, body.hw_type, body.subsystem);
        return {
            statusCode: HttpStatus.OK,
            message: 'Created a dynamic rule for tag_id: ' + body.tag_id + ' by user: ' + user.username,
            data: result,
        };
    }

    // delete a single dynamic rule
    @Delete('/v1/value/rule/:tag_value_rule_id')
    @ApiParam({ name: 'tag_value_rule_id', required: true })
    async deleteTagValueRule(@Req() request: Request, @Param('tag_value_rule_id') tag_value_rule_id: string) {
        const user = await User.getUserByRequest(request);
        const result = await this.tagService.deleteTagValueRule(tag_value_rule_id);
        return {
            statusCode: HttpStatus.OK,
            message: 'Deleted dynamic rule: ' + tag_value_rule_id + ' by user: ' + user.username,
            data: result,
        };
    }

    // delete all tag_value_ids from a given item_id
    @Delete('/v1/value/items/all')
    @ApiBody({ schema: { type: 'object', properties: { item_id: { type: 'string' } } }, required: true })
    async deleteTagValuesByItem(@Req() request: Request, @Body() body?: any): Promise<TagValueItemsResponseDTO> {
        const user = await User.getUserByRequest(request);
        if (!body.item_id) {
            throw new XormonException('Missing item_id.', HttpStatus.BAD_REQUEST);
        }

        const result = await this.tagService.deleteTagValuesByItem(body.item_id);
        return {
            statusCode: HttpStatus.OK,
            message: 'Deleted all tag:value pairings for item_id: ' + body.item_id + ' by user: ' + user.username,
            data: result,
        };
    }

}
