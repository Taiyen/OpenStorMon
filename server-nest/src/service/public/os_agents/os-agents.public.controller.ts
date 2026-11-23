import { Controller, Get, HttpStatus, Req } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { requirePublicCaller } from '../common/public-caller';
import { PublicOsAgentsResponseDTO } from './os-agents.public.dto';
import { OsAgentsPublicService } from './os-agents.public.service';

@ApiTags('PublicArchitecture')
@Controller('api/public/v1/architecture')
export class OsAgentsPublicController {
  constructor(private readonly osAgentsPublicService: OsAgentsPublicService) {}

  @ApiOperation({ summary: 'The objects the OS Agent status page lists, those the apiKey owner may see, with the agent columns of that page' })
  @ApiResponse({ status: HttpStatus.OK, type: PublicOsAgentsResponseDTO })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED })
  @Get('os_agents')
  async list(@Req() request: Request): Promise<PublicOsAgentsResponseDTO> {
    const caller = await requirePublicCaller(request);
    return {
      statusCode: HttpStatus.OK,
      data: await this.osAgentsPublicService.list(caller, request),
    };
  }
}
