import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Put, Query, Req, Res, UseGuards } from '@nestjs/common';
import { createHash } from 'crypto';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ArrayResponseDTO, BasicResponseDTO } from '@xormon/common/basicResponse.dto';
import {
  CreateOtelDestinationDTO,
  OtelDestinationResponseDTO,
  OtelDestinationsResponseDTO,
  OtelExporterDestinationsResponseDTO,
  OtelExportSelection,
  OtelChangesResponseDTO,
  OtelPlanResponseDTO,
  OtelPlatformsResponseDTO,
  OtelResourcesResponseDTO,
  OtelTestDestinationDTO,
  OtelTestResponseDTO,
  OtelVolumeEstimateResponseDTO,
  UpdateOtelDestinationDTO,
} from '@xormon/common/otel.dto';
import { auditEventId } from '@xormon/entity/auditEvent.entity';
import { AdminModifyGuard } from '@xormon/guard/adminModify.guard';
import { MicroserviceGuard } from '@xormon/guard/microservice.guard';
import { Audit } from '@xormon/service/configuration/Audit';
import { User } from '@xormon/service/users/User';
import { Request, Response } from 'express';
import { OtelService } from './otel.service';

@ApiBearerAuth()
@ApiTags('otel')
@Controller('api/otel/v1')
@UseGuards(AdminModifyGuard)
export class OtelController {
  constructor(private readonly otelService: OtelService) { }

  @Get('licensed')
  async getLicensedTechnologies(): Promise<ArrayResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await this.otelService.getLicensedTechnologies(),
    };
  }

  @Get('platforms')
  getPlatforms(): OtelPlatformsResponseDTO {
    return {
      statusCode: HttpStatus.OK,
      data: this.otelService.getPlatforms(),
    };
  }

  @Get('plan')
  async getPlan(): Promise<OtelPlanResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await this.otelService.getPlan(),
    };
  }

  @Get('granularities/:class/:subsystem')
  async getGranularities(
    @Param('class') _class: string,
    @Param('subsystem') subsystem: string,
    @Query('hw_type') hw_type?: string
  ): Promise<ArrayResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await this.otelService.getGranularities(_class, hw_type || '', subsystem),
    };
  }

  @Post('resources')
  @HttpCode(HttpStatus.OK)
  async getResources(@Body() body: { itemIds: string[]; }): Promise<OtelResourcesResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await this.otelService.getResources(body?.itemIds ?? []),
    };
  }

  @Get('resources/all')
  async getAllResources(
    @Query('after') after?: string,
    @Query('limit') limit?: string
  ): Promise<OtelResourcesResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await this.otelService.getAllResources(after, limit ? +limit : undefined),
    };
  }

  @Get('resources/changes')
  async getResourceChanges(@Query('since') since?: string): Promise<OtelChangesResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await this.otelService.getResourceChanges(since),
    };
  }

  @Get('exporter/destinations')
  @UseGuards(MicroserviceGuard)
  async getExporterDestinations(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response
  ): Promise<OtelExporterDestinationsResponseDTO | undefined> {
    const destinations = await this.otelService.getExporterDestinations();
    const etag = `"${createHash('sha256').update(JSON.stringify(destinations)).digest('base64url')}"`;

    response.setHeader('ETag', etag);
    response.setHeader('Cache-Control', 'no-cache');

    if (request.headers['if-none-match'] === etag) {
      response.status(HttpStatus.NOT_MODIFIED);
      return undefined;
    }

    return {
      statusCode: HttpStatus.OK,
      data: destinations,
    };
  }

  @Get('destinations')
  async getDestinations(): Promise<OtelDestinationsResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await this.otelService.getDestinations(),
    };
  }

  @Get('destinations/:otel_destination_id')
  async getDestination(
    @Param('otel_destination_id') otel_destination_id: string
  ): Promise<OtelDestinationResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await this.otelService.getDestination(otel_destination_id),
    };
  }

  @Post('destinations')
  async createDestination(
    @Req() request: Request,
    @Body() destination: CreateOtelDestinationDTO
  ): Promise<OtelDestinationResponseDTO> {
    const user = await User.getUserByRequest(request);
    const saved = await this.otelService.createDestination(destination, user.user_id);

    Audit.log(request, auditEventId.OTEL_DESTINATION_ADD, saved.label, user.user_id);

    return {
      statusCode: HttpStatus.CREATED,
      message: 'OTel destination saved successfully',
      data: saved,
    };
  }

  @Post('destinations/test')
  @HttpCode(HttpStatus.OK)
  async testDestination(@Body() destination: OtelTestDestinationDTO): Promise<OtelTestResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await this.otelService.testDestination(destination),
    };
  }

  @Put('destinations/:otel_destination_id')
  async updateDestination(
    @Req() request: Request,
    @Param('otel_destination_id') otel_destination_id: string,
    @Body() destination: UpdateOtelDestinationDTO
  ): Promise<OtelDestinationResponseDTO> {
    const user = await User.getUserByRequest(request);
    const updated = await this.otelService.updateDestination(otel_destination_id, destination, user.user_id);

    Audit.log(request, auditEventId.OTEL_DESTINATION_EDIT, updated.label, user.user_id);

    return {
      statusCode: HttpStatus.OK,
      message: 'OTel destination updated successfully',
      data: updated,
    };
  }

  @Put('destinations/:otel_destination_id/enabled')
  async setDestinationEnabled(
    @Req() request: Request,
    @Param('otel_destination_id') otel_destination_id: string,
    @Body() body: { enabled: boolean; }
  ): Promise<OtelDestinationResponseDTO> {
    const user = await User.getUserByRequest(request);
    const enabled = !!body?.enabled;
    const updated = await this.otelService.setEnabled(otel_destination_id, enabled);

    Audit.log(
      request,
      auditEventId.OTEL_DESTINATION_EDIT,
      `${updated.label} (${enabled ? 'enabled' : 'disabled'})`,
      user.user_id
    );

    return {
      statusCode: HttpStatus.OK,
      message: `OTel destination ${enabled ? 'enabled' : 'disabled'}`,
      data: updated,
    };
  }

  @Delete('destinations/:otel_destination_id')
  async deleteDestination(
    @Req() request: Request,
    @Param('otel_destination_id') otel_destination_id: string
  ): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request);
    const destination = await this.otelService.getDestination(otel_destination_id);

    await this.otelService.deleteDestination(otel_destination_id);

    Audit.log(request, auditEventId.OTEL_DESTINATION_DELETE, destination.label, user.user_id);

    return {
      statusCode: HttpStatus.OK,
      message: 'OTel destination deleted successfully',
    };
  }

  @Post('estimate')
  async estimateVolume(@Body() selection: OtelExportSelection): Promise<OtelVolumeEstimateResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await this.otelService.estimateVolume(selection),
    };
  }
}
