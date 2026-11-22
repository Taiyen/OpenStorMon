import { Body, Controller, Get, HttpStatus, Param, ParseBoolPipe, Post, Delete, Query, Req, SetMetadata, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ClassesResponseDTO, HwTypesResponseDTO, Item, ItemsResponseDTO, ItemsSearchResponseDTO, MetricsResponseDTO, Property, PropsResponseDTO, SubsystemsResponseDTO, VendorKeysResponseDTO } from '@dto/architecture.dto';
import { TagService } from '@xormon/service/tag/tag.service';
import { ClassKey } from "@const/class.constants";
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { Request } from 'express';
import { ApiKey } from '../ApiKey';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { CreateItemsForTagBody, DeleteItemsByIdsBody, TagCategoriesResponseDTO, TagResponseDTO, TagsResponseDTO } from '@dto/tag.dto';
import { PublicItemTagsResponseDTO } from './tags.public.dto';
import { XormonException } from '@xormon/exception/xormon.exception';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Http } from 'winston/lib/winston/transports';
import { TagWrapper } from '@xormon/service/tag/TagWrapper';
import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@entity/objectItem.entity';
import { In } from 'typeorm';
import { AuditEvent, auditEventId } from '@entity/auditEvent.entity';
import { Audit } from '@xormon/service/configuration/Audit';
import { PublicObjectDisplay } from '../architecture/object-display.public';

@ApiTags('PublicTag')
@Controller('api/public/v1/tags')
export class TagPublicController {
  constructor(private readonly tagService: TagService) { }

  @SetMetadata('roles', ['admin'])
  @Get('/')
  async getTags(@Req() request: Request): Promise<TagsResponseDTO> {
    /* const user = await ApiKey.getUserByRequest(request, true); */

    return {
      statusCode: HttpStatus.OK,
      data: await this.tagService.getAllTags()
    }
  }

  @SetMetadata('roles', ['admin'])
  @ApiOperation({
    summary: 'Tags assigned to one item',
    description: 'Direct tag_value_items assignments only. No inheritance. Admin apiKey required (403 from the roles guard).',
  })
  @ApiParam({ name: 'item_id', description: 'Architecture item id' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: PublicItemTagsResponseDTO,
    description: 'Item header plus tags. Known item with no tags is 200 and tags: [].',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Unknown or deleted item_id',
  })
  @Get('/items/:item_id')
  async getTagsForItem(@Param("item_id") item_id: string): Promise<PublicItemTagsResponseDTO> {
    if (!item_id) {
      throw new XormonException('Missing item_id.', HttpStatus.BAD_REQUEST);
    }
    return {
      statusCode: HttpStatus.OK,
      data: await this.tagService.getTagsForItem(item_id)
    }
  }

  @SetMetadata('roles', ['admin'])
  @Get('/:tag_id/items')
  async getTagItemsByTagId(@Param("tag_id") tag_id: string): Promise<BasicResponseDTO> {
    if (!tag_id) {
      throw new XormonException('Missing tag_id.', HttpStatus.BAD_REQUEST);
    }
    const tag = await this.tagService.getTagsItemsByTagId(tag_id);
    const display = await PublicObjectDisplay.for(tag.items);
    return {
      statusCode: HttpStatus.OK,
      data: { ...tag, items: tag.items.map(item => display.decorate(item)) }
    }
  }

  @SetMetadata('roles', ['admin'])
  @Get('/categories')
  async getAllTagsCategories(): Promise<TagCategoriesResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await this.tagService.getAllTagsCategories()
    }
  }

  @SetMetadata('roles', ['admin'])
  @Post('/')
  async createTag(@Req() request: Request, @Body() body: any): Promise<BasicResponseDTO>{
    const user = await ApiKey.getUserByRequest(request, true);

    const result = await this.tagService.createTag(body, user.user_id);
    if (result) {
      if (body.category_label) {
        Audit.log(request, auditEventId.TAG_UNDER_CATEGORY_ADD, `${body.category_label}: ${body.label}`, user.user_id);
      } else {
        Audit.log(request, auditEventId.TAG_ADD, body.label, user.user_id);
      }
      return {
        statusCode: HttpStatus.CREATED,
        message: "Tag created successfully",
        data: {
          tag_id: result.tag_id,
          tag_label: body.label,
          /* created_at: result.createdAt,
          updated_at: result.updatedAt */
        }
      }
    } else {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: "Tag not created"
      }
    }
  }

  @SetMetadata('roles', ['admin'])
  @Post('/categories')
  async createCategory(@Req() request: Request, @Body() body: any): Promise<BasicResponseDTO>{
    const user = await ApiKey.getUserByRequest(request, true);
    const result = await this.tagService.createCategory(body, user.user_id);
    if (result) {
      Audit.log(request, auditEventId.TAG_CATEGORY_ADD, body.category_label, user.user_id);
      return {
        statusCode: HttpStatus.CREATED,
        message: "Tag category successfully created",
        data: {
          category_id: result.tag_id,
          category_label: result.label,
          /* created_at: result.createdAt,
          updated_at: result.updatedAt */
        }
      }
    } else {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: "Tag category not created"
      }
    }
  }

  @SetMetadata('roles', ['admin'])
  @Delete('/:tag_id')
  async deleteTag(@Req() request: Request, @Param('tag_id') tag_id: string): Promise<BasicResponseDTO> {
    const user = await ApiKey.getUserByRequest(request, true);
    const deleted = await this.tagService.deleteTag(tag_id, user, request);
    if (deleted.affected > 0) {
      return {
        statusCode: HttpStatus.OK,
        message: `tag with id ${tag_id} was deleted`
      };
    } else {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: `no items were deleted`
      }
    }
  }

  @SetMetadata('roles', ['admin'])
  @Delete('/categories/:category_id')
  async deleteCategory(@Req() request: Request, @Param("category_id") category_id: string): Promise<BasicResponseDTO> {
    const user = await ApiKey.getUserByRequest(request, true);
    const deleted = await this.tagService.deleteCategory(category_id, request, user);
    if (deleted) {
      return {
        statusCode: HttpStatus.OK,
        message: `category was successfully deleted`
      }
    }
  }

  @SetMetadata('roles', ['admin'])
  @Post('/:tag_id/items')
  async createItems(@Req() request: Request, @Param('tag_id') tag_id: string, @Body() body: CreateItemsForTagBody): Promise<BasicResponseDTO> {
    const user = await ApiKey.getUserByRequest(request, true);
    if (!tag_id) {
      throw new XormonException('Missing tag_id.', HttpStatus.BAD_REQUEST);
    }
    return {
      statusCode: HttpStatus.CREATED,
      data: await this.tagService.createItems(body, tag_id, user.user_id, request)
    }
  }

  @SetMetadata('roles', ['admin'])
  @Delete('/:tag_id/items')
  async deleteItemsFromTag(@Req() request: Request, @Param('tag_id') tag_id: string, @Body() body: DeleteItemsByIdsBody): Promise<BasicResponseDTO> {
    if (!tag_id) {
      throw new XormonException('Missing tag_id.', HttpStatus.BAD_REQUEST);
    }
    const user = await ApiKey.getUserByRequest(request, true);
    const deleted = await this.tagService.deleteItemsFromTag(body, tag_id, request, user);
    if (deleted.affected > 0) {
      return {
        statusCode: HttpStatus.OK,
        message: `${deleted.affected} ${deleted.affected === 1 ? 'item was' : 'items were'} successfully deleted`
      };
    } else {
      return {
        statusCode: HttpStatus.NO_CONTENT,
        message: `No items were deleted`
      }
    }
  }

  @SetMetadata('roles', ['admin'])
  @Get('/search-items/')
  async searchItems(@Query('tag') tag, @Query('category') category_label) {
    let tagLabel = tag;
    let value = category_label ? category_label  : 'self';

    if (value !== 'self') {
      tagLabel = category_label;
      value = tag;
    }

    try {
      let items = await TagWrapper.tagSearch(tagLabel, value);
      const display = await PublicObjectDisplay.for(items);
      return {
        statusCode: HttpStatus.OK,
        data: items.map(item => {
          // item.hw_type is the display name here, not a lookup key
          const shown = display.displayOf({ item_id: item.item_id, hw_type: item.hw_type, subsystem: item.subsystem, class: item.hw_type_entity.class });
          return {
            item_id: item.item_id,
            label: item.label,
            // hw_type keeps the display name for existing clients; hw_type_key is the real platform key
            hw_type: item.hw_type_entity.label,
            hw_type_key: item.hw_type,
            class: item.hw_type_entity.class,
            subsystem: item.subsystem,
            created_at: item.createdAt,
            updated_at: item.updatedAt,
            class_label: shown.class_label,
            hw_type_label: shown.hw_type_label,
            subsystem_label: shown.subsystem_label,
            ui_path: shown.ui_path,
          }
        })
      }
    } catch (error) {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: `Bad request`
      }
    }
  }
}
