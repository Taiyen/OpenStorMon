import { Controller, Get, HttpStatus, Param, Post, Query, UseInterceptors, UseGuards, Body } from '@nestjs/common';
import { UserMatchGuard } from '@xormon/guard/userMatch.guard';
import { AdminModifyGuard } from '@xormon/guard/adminModify.guard';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SearchItemResponseDTO } from '@dto/searchResponse.dto';
import { Item as ItemClass } from '@xormon/service/configuration/Item';
import { URL } from '@xormon/service/menu/menu/URL';
import { AddRecentlySearchedDTO, RecentlySearchedResponseDTO } from '@dto/recentlySearched.dto';
import { RecentlySearchedWrapper } from './RecentlySearchedWrapper';

import { SearchInterceptor } from '@xormon/interceptor/search.interceptor';
import { Item } from '@dto/architecture.dto';
import { ObjectItemToArchItem, addRootParent } from '../metrics/Definitions';
import { TagWrapper } from '../tag/TagWrapper';
import { WorksheetViewNormal } from 'exceljs';
import { exclude } from '@xormon/service/configuration/Item';

@ApiTags('Search')
@ApiBearerAuth()
@Controller('api/search')
export class SearchController {
  constructor() {}

  // deprecated?
  /* @Get('v1/item/')
  @UseInterceptors(SearchInterceptor)
  async searchAllItem(@Query('page') page?: number, @Query('limit') limit?: number): Promise<SearchItemResponseDTO> {
    return await this.searchItem(page, limit);
  } */

  @Get('v1/item')
  @UseInterceptors(SearchInterceptor)
  async searchItem(
    @Query('search') search?: string,
    @Query('wwn') wwn?: string,
    @Query('ip') ip?: string,
    @Query('mac') mac?: string,
    @Query('volid') volid?: string,
    @Query('tag') tag?: string | string[],
    @Query('regex') regex?: string,
    @Query('hw_type') hwType?: string | string[],
    @Query('subsystem') subsystem?: string | string[],
    @Query('class') className?: string | string[],
    @Query('health_status') healthStatus?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number
  ): Promise<SearchItemResponseDTO> {

    let queryValuesObject = {
      ...(search && { search }),
      ...(wwn && { wwn }),
      ...(ip && { ip }),
      ...(mac && { mac }),
      ...(volid && { volid }),
      ...(tag && { tag }),
      ...(regex && { regex }),
      ...(hwType && {hwType}),
      ...(subsystem && {subsystem}),
      ...(className && {className}),
      ...(healthStatus && {healthStatus}),
    };

    let searchResult = addRootParent(
      ObjectItemToArchItem(
        await ItemClass.search(queryValuesObject), true
      )
    )

    const dynamicTags = await TagWrapper.resolveDynamicTagsForItems(searchResult.map(r => r.item_id));

    let items = searchResult.map((result) => {
      const dynamicLabels = (dynamicTags[result.item_id] || [])
        .map(t => t.category ? `${t.category}:${t.label}` : t.label);
      const tags_labels = Array.from(new Set([...(result.tags_labels || []), ...dynamicLabels]));

      let res: Item = {
        item_id: result.item_id,
        label: result.label,
        hw_type: result.hw_type,
        subsystem: result.subsystem,
        class: result.class,
        root_parent: result.root_parent,
        url: URL.generate(result.hw_type, result.subsystem, result.item_id),
        root_parent_url: URL.generate(result.hw_type, result.root_parent? result.root_parent.subsystem : result.subsystem, result.root_parent ? result.root_parent.item_id : result.item_id),
        tags_labels: tags_labels,
        properties: result.properties,
        custom_links: result.custom_links,
      };

      return res;
    });

    // filter items without url
    items = items.filter(item => item.url !== null)

    limit = limit ? limit : items.length;

    const metadata = {
      start: page ? page * limit : 0,
      end: page
        ? page * limit + limit - 1 >= items.length
          ? items.length
          : page * limit + limit - 1
        : limit >= items.length
        ? items.length - 1
        : limit - 1,
      max: items.length - 1,
      page: page ? +page : 0,
    };

    if (metadata.start > metadata.max) {
      return {
        statusCode: HttpStatus.OK,
        data: {
          metadata: {
            start: metadata.start,
            end: metadata.end,
            max: metadata.max,
            page: metadata.page,
            info: 'the page number has a higher start index than the max index',
          },
          items: [],
        },
      };
    }

    if (items.length >= 1) {
      items = items.slice(metadata.start, metadata.end + 1);
    }
    return {
      statusCode: HttpStatus.OK,
      data: {
        metadata: metadata,
        items: items,
      },
    };
  }


  @Get('v1/recently_searched')
  @UseGuards(UserMatchGuard)
  async getAllRecentlySearched(@Query('user_id') user_id: string, @Query('limit') limit?: number): Promise<RecentlySearchedResponseDTO> {
    // if no limit is provided, return all
    return await new RecentlySearchedWrapper().getRecentlySearched(user_id, limit);
  }

  @Post('v1/recently_searched/add')
  @UseGuards(UserMatchGuard)
  async addRecentlySearched(
    @Body() body: AddRecentlySearchedDTO
  ): Promise<RecentlySearchedResponseDTO> {

    const { user_id, search_query } = body;
    if (!search_query || !user_id) {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: "Can't add an empty query. Please provide both user_id and search_query.",
        data: [],
      }
    }

    await new RecentlySearchedWrapper().addRecentlySearched(user_id, search_query);
    return {
      statusCode: HttpStatus.CREATED,
      message: 'Successfully added query: ' + "'" + search_query + "'" + ' to recently searched',
      data: await new RecentlySearchedWrapper().findRecentlySearched(user_id, search_query).then((res) => res.data),
    }
  }

  @Post('v1/recently_searched/delete')
  @UseGuards(UserMatchGuard)
  async deleteRecentlySearched(
    @Body() body: AddRecentlySearchedDTO
  ): Promise<RecentlySearchedResponseDTO> {

    const { user_id, search_query } = body;

    if (!search_query || !user_id) {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'Please provide both user_id and search_query, or consider deleting by ID instead.',
        data: [],
      }
    }

    await new RecentlySearchedWrapper().deleteRecentlySearched(user_id, search_query);
    return {
      statusCode: HttpStatus.OK,
      message: 'Successfully deleted query: ' + "'" + search_query + "'" + ' from recently searched',
      data: [],
    }
  }

  @Post('v1/recently_searched/delete/id')
  @UseGuards(AdminModifyGuard)
  async deleteRecentlySearchedId(
    @Query('recent_search_id') recent_search_id: string
  ): Promise<RecentlySearchedResponseDTO> {
    if (!recent_search_id) {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'Please provide a recent_search_id to delete.',
        data: [],
      }
    }

    const deletedQuery = await new RecentlySearchedWrapper().deleteRecentlySearchedById(recent_search_id);
    return {
      statusCode: HttpStatus.OK,
      message: 'Successfully deleted query: ' + "'" + deletedQuery + "'" + " with ID " + recent_search_id + ' from recently searched',
      data: [],
    }
  }

  // delete all recently searched queries from the database, keep the table
  @Post('v1/recently_searched/delete/all')
  @UseGuards(AdminModifyGuard)
  async deleteAllRecentlySearched(): Promise<RecentlySearchedResponseDTO> {
    await new RecentlySearchedWrapper().deleteAllRecentlySearched();
    return {
      statusCode: HttpStatus.OK,
      message: 'Successfully deleted all queries from recently searched',
      data: [],
    }
  }
}