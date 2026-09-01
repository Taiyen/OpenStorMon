import { Body, Controller, Get, HttpStatus, Param, ParseBoolPipe, Post, Delete, Query, Req, SetMetadata, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ClassesResponseDTO, HwTypesResponseDTO, Item, ItemsResponseDTO, ItemsSearchResponseDTO, MetricsResponseDTO, Property, PropsResponseDTO, SubsystemsResponseDTO, VendorKeysResponseDTO } from '@xormon/common/architecture.dto';
import { TagService } from '@xormon/service/tag/tag.service';
import { ClassKey } from "@const/class.constants";
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { Request } from 'express';
import { ApiKey } from '../ApiKey';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { CreateItemsForTagBody, DeleteItemsByIdsBody, TagCategoriesResponseDTO, TagResponseDTO, TagsResponseDTO } from '@xormon/common/tag.dto';
import { XormonException } from '@xormon/exception/xormon.exception';
import { BasicResponseDTO } from '@xormon/common/basicResponse.dto';
import { Http } from 'winston/lib/winston/transports';
import { TagWrapper } from '@xormon/service/tag/TagWrapper';
import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { In } from 'typeorm';
import { AuditEvent, auditEventId } from '@xormon/entity/auditEvent.entity';
import { Audit } from '@xormon/service/configuration/Audit';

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
  @Get('/:tag_id/items')
  async getTagItemsByTagId(@Param("tag_id") tag_id: string): Promise<BasicResponseDTO> {
    if (!tag_id) {
      throw new XormonException('Missing tag_id.', HttpStatus.BAD_REQUEST);
    }
    return {
      statusCode: HttpStatus.OK,
      data: await this.tagService.getTagsItemsByTagId(tag_id)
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
      return {
        statusCode: HttpStatus.OK,
        data: items.map(item => {
          return {
            item_id: item.item_id,
            label: item.label,
            hw_type: item.hw_type_entity.label,
            subsystem: item.subsystem,
            created_at: item.createdAt,
            updated_at: item.updatedAt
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
