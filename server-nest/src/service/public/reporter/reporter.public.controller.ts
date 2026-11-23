import { Controller, Get, HttpStatus, Param, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  PublicMailGroupConflictResponseDTO,
  PublicMailGroupsResponseDTO,
  PublicReportConflictResponseDTO,
  PublicReportResponseDTO,
  PublicReportsResponseDTO,
} from './reporter.public.dto';
import { JoiValidationPipe } from '@xormon/pipe/joiValidation.pipe';
import { Request } from 'express';
import * as Joi from 'joi';
import { requirePublicCaller } from '../common/public-caller';
import { ACCEPTED_SCHEDULE_FORMS } from './report-schedule';
import { ReporterPublicService } from './reporter.public.service';

const LIST_QUERY_SCHEMA = Joi.object({
  recipient: Joi.string().optional(),
  schedule: Joi.string().optional(),
  label: Joi.string().optional(),
});

const MAIL_GROUPS_QUERY_SCHEMA = Joi.object({
  recipient: Joi.string().optional(),
  label: Joi.string().optional(),
});

@ApiTags('PublicReports')
@Controller('api/public/v1/reports')
export class ReporterPublicController {
  constructor(private readonly reporterPublicService: ReporterPublicService) {}

  @ApiOperation({ summary: 'Reports the apiKey owner may see — schedule and recipients, no addresses' })
  @ApiQuery({ name: 'recipient', required: false, type: String })
  @ApiQuery({
    name: 'schedule',
    required: false,
    type: String,
    description:
      `Only the reports that run on this schedule: ${ACCEPTED_SCHEDULE_FORMS}. A word is a step of one (daily is every day). ` +
      'The scheduler runs every report with a step of one, so a cadence of more than one step finds none.',
  })
  @ApiQuery({ name: 'label', required: false, type: String, description: 'Exact label. Returns every visible match.' })
  @ApiResponse({ status: HttpStatus.OK, type: PublicReportsResponseDTO })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST })
  @ApiResponse({ status: HttpStatus.FORBIDDEN })
  @ApiResponse({ status: HttpStatus.NOT_FOUND })
  @ApiResponse({ status: HttpStatus.CONFLICT })
  @Get('/')
  async listReports(
    @Req() request: Request,
    @Query(new JoiValidationPipe(LIST_QUERY_SCHEMA)) query: { recipient?: string; schedule?: string; label?: string } = {},
  ): Promise<PublicReportsResponseDTO> {
    const caller = await requirePublicCaller(request);
    return {
      statusCode: HttpStatus.OK,
      data: await this.reporterPublicService.listReports(caller, query || {}),
    };
  }

  @ApiOperation({ summary: 'Mail groups the apiKey owner may see — labels and address counts, no addresses' })
  @ApiQuery({
    name: 'recipient',
    required: false,
    type: String,
    description: 'A mail group id or label, as GET reports takes it, or one address the group sends to.',
  })
  @ApiQuery({ name: 'label', required: false, type: String })
  @ApiResponse({ status: HttpStatus.OK, type: PublicMailGroupsResponseDTO })
  @ApiResponse({ status: HttpStatus.FORBIDDEN })
  @ApiResponse({ status: HttpStatus.NOT_FOUND })
  @ApiResponse({ status: HttpStatus.CONFLICT, type: PublicMailGroupConflictResponseDTO })
  @Get('/mail-groups')
  async listMailGroups(
    @Req() request: Request,
    @Query(new JoiValidationPipe(MAIL_GROUPS_QUERY_SCHEMA)) query: { recipient?: string; label?: string } = {},
  ): Promise<PublicMailGroupsResponseDTO> {
    const caller = await requirePublicCaller(request);
    return {
      statusCode: HttpStatus.OK,
      data: await this.reporterPublicService.listMailGroups(caller, query || {}),
    };
  }

  @ApiOperation({ summary: 'One report the apiKey owner may see, with its items as stored' })
  @ApiParam({ name: 'report_ref', description: 'UUID, or a URL-encoded label' })
  @ApiResponse({ status: HttpStatus.OK, type: PublicReportResponseDTO })
  @ApiResponse({ status: HttpStatus.FORBIDDEN })
  @ApiResponse({ status: HttpStatus.NOT_FOUND })
  @ApiResponse({ status: HttpStatus.CONFLICT, type: PublicReportConflictResponseDTO })
  @Get('/:report_ref')
  async getReport(
    @Req() request: Request,
    @Param('report_ref') reportRef: string,
  ): Promise<PublicReportResponseDTO> {
    const caller = await requirePublicCaller(request);
    return {
      statusCode: HttpStatus.OK,
      data: await this.reporterPublicService.getReport(caller, reportRef),
    };
  }
}
