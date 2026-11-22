import { Body, Controller, HttpStatus, Post, Req, UsePipes } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { JoiValidationPipe } from '@xormon/pipe/joiValidation.pipe';
import { Request } from 'express';
import * as Joi from 'joi';
import { requirePublicCaller } from '../common/public-caller';
import { LogPublicService, PublicLogsData, PublicLogsRequest } from './log.public.service';

const BODY_SCHEMA = Joi.object({
  item_ids: Joi.array().items(Joi.string(), Joi.number()).optional(),
  names: Joi.array().items(Joi.string().min(1)).optional(),
  subject: Joi.object({
    class: Joi.string().optional(),
    hw_type: Joi.string().optional(),
    subsystem: Joi.string().optional(),
  }).min(1).optional(),
  start: Joi.number().required(),
  end: Joi.number().required(),
  severity: Joi.string().optional(),
  source: Joi.string().valid('aix', 'agent').optional(),
}).or('item_ids', 'names', 'subject');

@ApiTags('PublicLogs')
@Controller('api/public/v1/logs')
export class LogPublicController {
  constructor(private readonly logPublicService: LogPublicService) {}

  @ApiOperation({ summary: 'OS-agent log rows the private log data door already returns' })
  @Post()
  @UsePipes(new JoiValidationPipe(BODY_SCHEMA))
  async query(@Req() request: Request, @Body() body: PublicLogsRequest): Promise<{ statusCode: number; data: PublicLogsData }> {
    const caller = await requirePublicCaller(request);
    return {
      statusCode: HttpStatus.OK,
      data: await this.logPublicService.query(caller, body, request),
    };
  }
}
