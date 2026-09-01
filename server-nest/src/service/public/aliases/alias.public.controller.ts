import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBody,
} from '@nestjs/swagger';

import {
  Item,
  ItemAliasesResponseDTO,
} from '@dto/architecture.dto';
import {
  Alias,
} from '@dto/alias.dto';
import { AliasService } from '@xormon/service/architecture/alias.service';
import { ArchitectureService } from '@xormon/service/architecture/architecture.service';
import { UserModifyGuard } from '@xormon/guard/userModify.guard';
import { Architecture } from '@xormon/service/architecture/Architecture';
import { BasicResponseDTO } from '@xormon/common/basicResponse.dto';
import { XormonException } from '@xormon/exception/xormon.exception';
import { HttpsMiddleware } from '@xormon/middleware/https.middleware';
import { AuditEvent, auditEventId } from '@xormon/entity/auditEvent.entity';
import { Audit } from '@xormon/service/configuration/Audit';
import { ElicitRequestParamsSchema } from "@modelcontextprotocol/sdk/types";
import { ApiKey } from "../ApiKey";
import { request } from "http";

@ApiTags('PublicAlias')
@Controller('api/public/v1/alias')
export class AliasPublicController {
  constructor(
    private readonly aliasService: AliasService,
    private readonly architectureService: ArchitectureService
  ) { }

  @SetMetadata('roles', ['admin'])
  @ApiOperation({ summary: 'Fetches all items with aliases' })
  @ApiResponse({
    status: HttpStatus.OK,
    type: ItemAliasesResponseDTO,
    description: 'List of items with aliases',
  })
  @Get('/')
  async getAliases(): Promise<ItemAliasesResponseDTO> {
    const transformedAliasObjects = Architecture.sortByLabel(
      await this.aliasService.getItemsWithAlias()
    ).map((aliasObj) => {
      return {
        item_id: aliasObj.item_id,
        label: aliasObj.label,
        alias: aliasObj.alias,
      };
    });

    return {
      statusCode: HttpStatus.OK,
      data: transformedAliasObjects,
    };
  }

  @SetMetadata('roles', ['admin'])
  @ApiOperation({ summary: 'Deletes multiple aliases by item IDs' })
  @ApiBody({
    description: 'Array of item IDs whose aliases should be deleted',
    schema: {
      type: 'array',
      items: {
        type: 'string',
        example: '123e4567-e89b-12d3-a456-426614174000',
      },
      example: ['123e4567-e89b-12d3-a456-426614174000'],
    },
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: BasicResponseDTO,
    description: 'Aliases successfully deleted',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    type: BasicResponseDTO,
    description: 'An error occurred while deleting aliases',
  })
  @Delete('/multiple')
  async deleteAliases(@Req() request, @Body() itemIds: string[]): Promise<BasicResponseDTO> {
    try {
      if (!itemIds || !Array.isArray(itemIds) || itemIds.length === 0) {
        throw new XormonException('No item IDs provided', HttpStatus.BAD_REQUEST);
      }

      const allStrings = itemIds.every(id => typeof id === 'string');
      if (!allStrings) {
        throw new XormonException('All item IDs must be strings', HttpStatus.BAD_REQUEST);
      }
      const user = await ApiKey.getUserByRequest(request, true);
      const aliasesToDelete = await this.aliasService.getAliasesByObjectItemIds(itemIds);
      const deletedCount = await this.aliasService.deleteMultipleAliases(itemIds, request, user, aliasesToDelete);

      return {
        statusCode: HttpStatus.OK,
        message:
          deletedCount === 0
            ? 'No aliases deleted.'
            : `Successfully deleted ${deletedCount} alias${deletedCount === 1 ? '' : 'es'}.`,
      };
    } catch (error) {
      console.error(error);
      throw new XormonException(
        error instanceof XormonException
          ? error.message
          : 'An error occurred while deleting aliases',
        error instanceof XormonException ? error.getStatus() : HttpStatus.BAD_REQUEST
      );
    }
  }


  @UseGuards(UserModifyGuard)
  @ApiOperation({ summary: 'Creates or updates aliases for items' })
  @ApiBody({
    description: 'List of alias definitions',
    type: [Alias],
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: BasicResponseDTO,
    description: 'Aliases saved and returned with item labels',
  })
  @Post('/')
  async saveAliases(@Req() request, @Body() aliases: Alias[]): Promise<BasicResponseDTO> {
    const invalidAliases = aliases.filter(
      alias => alias.alias == null || alias.item_id == null
    );
    const user = await ApiKey.getUserByRequest(request, true);

    if (invalidAliases.length > 0) {
      throw new XormonException('Missing required field(s): item_id, alias', HttpStatus.BAD_REQUEST, 'Missing required field(s): item_id, alias')
    }

    await this.aliasService.saveAliases(aliases);

    const items = await this.architectureService.getItemsByIds(
      aliases.map((item) => item.item_id), false, true
    );

    for (const item of items) {
      Audit.log(request, auditEventId.ALIAS_ADD, item.alias, user.user_id);
    }

    return {
      statusCode: HttpStatus.CREATED,
      data: items.map((item) => {
        return {
          item_id: item.item_id,
          alias: item.alias,
          label: item.label
        };
      }),
    };
  }
}
