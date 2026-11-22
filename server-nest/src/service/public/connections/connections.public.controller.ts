import { Controller, Get, HttpStatus, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import * as Joi from 'joi';
import { PUBLIC_NAME_OPS } from '@dto/architecture.dto';
import { PublicConnectionsQueryDTO, PublicConnectionsResponseDTO } from './connections.public.dto';
import { JoiValidationPipe } from '@xormon/pipe/joiValidation.pipe';
import { pagesOfIds } from '../common/object-pages-by-id';
import { requirePublicCaller } from '../common/public-caller';
import { ConnectionsPublicService } from './connections.public.service';

const CONNECTIONS_QUERY_SCHEMA = Joi.object({
  name: Joi.string().min(1).optional(),
  name_op: Joi.string().valid(...PUBLIC_NAME_OPS).optional(),
  class: Joi.string().optional(),
  hw_type: Joi.string().optional(),
}).with('name_op', 'name');

@ApiTags('PublicConnections')
@Controller('api/public/v1/connections')
export class ConnectionsPublicController {
  constructor(private readonly connectionsPublicService: ConnectionsPublicService) {}

  @ApiOperation({ summary: 'Configured connections the apiKey owner may see, with their state and object count; never their configuration' })
  @ApiQuery({ name: 'name', required: false, type: String, description: 'A connection name, matched literally, case aside' })
  @ApiQuery({ name: 'name_op', required: false, enum: PUBLIC_NAME_OPS, description: 'How the name matches; eq by default' })
  @ApiQuery({ name: 'class', required: false, type: String })
  @ApiQuery({ name: 'hw_type', required: false, type: String })
  @ApiResponse({ status: HttpStatus.OK, type: PublicConnectionsResponseDTO })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST })
  @Get()
  async list(
    @Req() request: Request,
    @Query(new JoiValidationPipe(CONNECTIONS_QUERY_SCHEMA)) query: PublicConnectionsQueryDTO,
  ): Promise<PublicConnectionsResponseDTO> {
    const caller = await requirePublicCaller(request);
    const rows = await this.connectionsPublicService.list(caller, query);
    // each device a connection names gets its UI page, read once for the answer
    const pages = await pagesOfIds(rows.flatMap((row) => (row.objects?.devices ?? []).map((device) => device.item_id)));
    return {
      statusCode: HttpStatus.OK,
      data: rows.map((row) => (row.objects ? {
        ...row,
        objects: { ...row.objects, devices: (row.objects.devices ?? []).map((device) => ({ ...device, ui_path: pages.get(device.item_id) ?? null })) },
      } : row)),
    };
  }
}
