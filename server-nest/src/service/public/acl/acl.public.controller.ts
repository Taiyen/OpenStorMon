import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';

import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import { ResponseInterceptor } from '@xormon/interceptor/response.interceptor';

import {
  PublicACLRuleDTO,
  PublicACLRulesDTO,
  PublicACLResponseDTO,
  PublicACLSingleResponseDTO,
  PublicACLMultipleResponseDTO,
  PublicACLGroupDTO,
  PublicACLGroupResponseDTO,
} from '@xormon/common/publicAcl.dto';

import { AdminGuard } from '@xormon/guard/admin.guard';

import { AclPublicService } from './acl.public.service';

@ApiTags('PublicACL')
@Controller('api/public/v1/acl')
@UseInterceptors(ResponseInterceptor)
@UseGuards(AdminGuard)
export class AclPublicController {

  public constructor(
    private readonly service: AclPublicService,
  ) { }

  //#region ACL rules

  // TODO update documentation
  // Create/Update
  @ApiOperation({
    summary: 'Creates or updates a rule and returns it'
  })
  @ApiParam({
    name: 'group_id',
    required: true,
    description: 'The group ID',
    type: Number,
    example: 2,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: PublicACLSingleResponseDTO,
    description: 'Rule has been successfully created or updated',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    type: PublicACLSingleResponseDTO,
    description: 'Invalid rule syntax',
  })
  @ApiResponse({
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    type: PublicACLSingleResponseDTO,
    description: 'Attempting to update a non-existent rule or rule target doesn\'t exist',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: PublicACLSingleResponseDTO,
    description: 'Rule already exists',
  })
  @ApiBody({
    description: 'Rule definition. At least one of `class`, `hwType`, `subsystem` and `itemId` is required',
    type: PublicACLMultipleResponseDTO,
  })
  @Post('rules/:group_id')
  public async addRules(
    @Body() update: PublicACLRuleDTO | PublicACLRulesDTO,
    @Param('group_id') group_id: number
  ): Promise<PublicACLMultipleResponseDTO> {
    const invalidRules = this.service.validateRules(update);
    if (invalidRules.length > 0) {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'Invalid rule syntax',
        data: invalidRules,
      };
    }
    return await this.service.addRules(
      this.service.normalizedRules(update),
      group_id
    );
  }

  // Read
  @ApiOperation({
    summary: 'Fetches rules'
  })
  @ApiParam({
    name: 'group_id',
    required: true,
    description: 'The group ID',
    type: Number,
    example: 2,
  })
  @ApiQuery({
    name: 'rule_id',
    required: false,
    description: 'rules to fetch',
    type: String,
    example: '123e4567-e89b-12d3-a456-426614174000',
    isArray: true,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: PublicACLMultipleResponseDTO,
    description: 'Rules has been successfully fetched',
  })
  @Get('rules/:group_id')
  public async getRules(
    @Param('group_id') group_id: number,
    @Query('rule_id') rule_id?: string[]
  ): Promise<PublicACLMultipleResponseDTO> {
    return await this.service.getRules(group_id, rule_id);
  }

  // Delete
  @ApiOperation({
    summary: 'Deletes rules and returns them'
  })
  @ApiParam({
    name: 'group_id',
    required: true,
    description: 'The group ID',
    type: Number,
    example: 2,
  })
  @ApiBody({
    description: 'Object containing rule_id(s) to delete',
    type: Object,
    schema: {
      type: 'object',
      properties: {
        rule_id: {
          type: 'array',
          items: {
            type: 'string',
          },
          example: ['123e4567-e89b-12d3-a456-426614174000'],
        },
      },
      required: ['rule_id'],
    },
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: PublicACLMultipleResponseDTO,
    description: 'Rules have been successfully deleted',
  })
  @Delete('rules/:group_id')
  public async deleteRules(
    @Param('group_id') group_id: number,
    @Body() body: any
  ): Promise<PublicACLMultipleResponseDTO> {
    const toArray = (value) => Array.isArray(value) ? value : [value];
    const verifyBody = (body) => {
      const keys = Object.keys(body);
      if (!keys.includes("rule_id")) {
        return (keys.length === 0);
      }
      const arr = toArray(body.rule_id);
      return arr.every((x) => (typeof x === "string"));
    };

    if ((!verifyBody(body))) {
      return {
        data: null,
        statusCode: HttpStatus.BAD_REQUEST,
        message: "Body may only contain rule_id string or array of strings",
      };
    }

    return await this.service.deleteRules(group_id, toArray(body.rule_id));
  }

  //#region ACL groups


  // Create
  @ApiOperation({
    summary: 'Creates an ACL group and returns it'
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    type: PublicACLGroupResponseDTO,
    description: 'Group has been successfully created',
  })
  @ApiResponse({
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    type: PublicACLGroupResponseDTO,
    description: 'Referenced users not found',
  })
  @ApiBody({
    description: 'Group definition',
    type: PublicACLGroupDTO,
  })
  @Post('groups')
  public async addGroups(
    @Body() update: PublicACLGroupDTO
  ): Promise<PublicACLGroupResponseDTO> {
    return await this.service.addGroup(update);
  }

  // Update
  @ApiOperation({
    summary: 'Updates an ACL group and returns it'
  })
  @ApiParam({
    name: 'group_id',
    required: true,
    description: 'The group ID',
    type: Number,
    example: 2,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: PublicACLGroupResponseDTO,
    description: 'Group has been successfully updated',
  })
  @ApiResponse({
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    type: PublicACLGroupResponseDTO,
    description: 'Group or referenced users not found',
  })
  @ApiBody({
    description: 'Fields to update',
    type: PublicACLGroupDTO,
  })
  @Put('groups/:group_id')
  public async updateGroup(
    @Param('group_id') group_id: number,
    @Body() update: Partial<PublicACLGroupDTO>
  ): Promise<PublicACLGroupResponseDTO> {
    return await this.service.updateGroup(group_id, update);
  }

  // Delete
  @ApiOperation({
    summary: 'Deletes an ACL group and returns it'
  })
  @ApiParam({
    name: 'group_id',
    required: true,
    description: 'The group ID',
    type: Number,
    example: 2,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: PublicACLGroupResponseDTO,
    description: 'Group has been successfully deleted',
  })
  @ApiResponse({
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    type: PublicACLGroupResponseDTO,
    description: 'Group not found',
  })
  @Delete('groups/:group_id')
  public async deleteGroup(
    @Param('group_id') group_id: number
  ): Promise<PublicACLGroupResponseDTO> {
    return await this.service.deleteGroup(group_id);
  }

  // Read
  @ApiOperation({
    summary: 'Fetches gropus'
  })
  @ApiQuery({
    name: 'group_id',
    required: false,
    description: 'groups to fetch',
    example: 2,
    isArray: true,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: PublicACLGroupResponseDTO,
    description: 'Groups have been successfully fetched',
  })
  @Get('groups')
  public async getGroups(
    @Query('group_id') group_id?: number[]
  ): Promise<PublicACLGroupResponseDTO> {
    return await this.service.getGroups(group_id);
  }

}
