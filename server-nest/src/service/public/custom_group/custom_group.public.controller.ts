import {
  Controller,
  Get,
  HttpStatus,
  Param,
  Query,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  CustomGroupResponseDTO,
} from '@dto/customGroup.dto';
import {
  PublicCustomGroupConflictResponseDTO,
  PublicCustomGroupItemDTO,
  PublicCustomGroupsResponseDTO,
} from './custom_group.public.dto';
import { JoiValidationPipe } from '@xormon/pipe/joiValidation.pipe';
import { Request } from 'express';
import * as Joi from 'joi';
import { ApiKey } from '../ApiKey';
import {
  CustomGroupPublicService,
  PublicCustomGroupCaller,
  PublicCustomGroupListFilters,
} from './custom_group.public.service';

const LIST_QUERY_SCHEMA = Joi.object({
  class: Joi.string().optional(),
  hw_type: Joi.string().optional(),
  subsystem: Joi.string().optional(),
  label: Joi.string().optional(),
  item: Joi.string().optional(),
}).unknown(true).optional();

// HTTP door only; the operations and ACL law live in CustomGroupPublicService.
@ApiTags('PublicCustomGroup')
@Controller('api/public/v1/custom_groups')
export class CustomGroupPublicController {
  constructor(private readonly customGroupPublicService: CustomGroupPublicService) {}

  @ApiOperation({
    summary: 'List custom groups the apiKey owner may see (cards, not rule blobs)',
  })
  @ApiQuery({ name: 'class', required: false, type: String })
  @ApiQuery({ name: 'hw_type', required: false, type: String })
  @ApiQuery({ name: 'subsystem', required: false, type: String })
  @ApiQuery({
    name: 'label',
    required: false,
    type: String,
    description: 'Exact label match. Returns every visible match, never picks one.',
  })
  @ApiQuery({ name: 'item', required: false, type: String })
  @ApiResponse({
    status: HttpStatus.OK,
    type: PublicCustomGroupsResponseDTO,
    description: 'Visible custom group cards, sorted by label',
  })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'item id the caller may not see' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'item name with no visible match' })
  @ApiResponse({ status: HttpStatus.CONFLICT, description: 'item name with several visible matches' })
  @Get('/')
  async listCustomGroups(
    @Req() request: Request,
    @Query(new JoiValidationPipe(LIST_QUERY_SCHEMA)) query: PublicCustomGroupListFilters = {},
  ): Promise<PublicCustomGroupsResponseDTO> {
    const caller = await this.requireCaller(request);

    return {
      statusCode: HttpStatus.OK,
      data: await this.customGroupPublicService.listVisible(caller, query || {}),
    };
  }

  @ApiOperation({
    summary: 'Live members of one custom group, filtered by the caller ACL',
  })
  @ApiParam({
    name: 'custom_group_ref',
    description: 'UUID, or a URL-encoded label resolved over the caller visible set',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: PublicCustomGroupItemDTO,
    description: 'Members after live resolve and caller ACL. Empty group is 200 + [].',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'UUID unknown or not visible to the caller',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Label with no visible match',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    type: PublicCustomGroupConflictResponseDTO,
    description: 'Label with two or more visible matches; data is the candidates',
  })
  @Get('/:custom_group_ref/items')
  async getCustomGroupItems(
    @Req() request: Request,
    @Param('custom_group_ref') customGroupRef: string,
  ): Promise<PublicCustomGroupItemDTO> {
    const caller = await this.requireCaller(request);

    return {
      statusCode: HttpStatus.OK,
      data: await this.customGroupPublicService.getMembers(caller, customGroupRef),
    };
  }

  @ApiOperation({
    summary:
      'Read the definition and rules of one custom group. The rule payload may later drop or redact regex; it is included now.',
  })
  @ApiParam({
    name: 'custom_group_ref',
    description: 'UUID, or a URL-encoded label resolved over the caller visible set',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: CustomGroupResponseDTO,
    description: 'Group row plus formatted rules (list / regex / tags / parents / exclude)',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'UUID unknown or not visible to the caller',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Label with no visible match',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    type: PublicCustomGroupConflictResponseDTO,
    description: 'Label with two or more visible matches; data is the candidates',
  })
  @Get('/:custom_group_ref')
  async getCustomGroupDefinition(
    @Req() request: Request,
    @Param('custom_group_ref') customGroupRef: string,
  ): Promise<CustomGroupResponseDTO> {
    const caller = await this.requireCaller(request);

    return {
      statusCode: HttpStatus.OK,
      data: await this.customGroupPublicService.getDefinition(caller, customGroupRef),
    };
  }

  // Middleware already validated the key, but the user can still be gone -> 401.
  private async requireCaller(request: Request): Promise<PublicCustomGroupCaller> {
    const user = await ApiKey.getUserByRequest(request, true);
    if (!user) {
      throw new UnauthorizedException();
    }
    return {
      user_id: user.user_id,
      group_ids: (user.groups || []).map((group) => group.group_id),
    };
  }
}
