import { Body, Controller, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JoiValidationPipe } from '@xormon/pipe/joiValidation.pipe';
import { Request } from 'express';
import * as Joi from 'joi';
import { requirePublicCaller } from '../common/public-caller';
import {
  MAX_ASKED_ITEMS, MAX_MATCH_VALUES, MAX_PAGE_LIMIT, PLATFORM_EVENT_ORDERS, PlatformEventsData, PlatformEventsRequest,
} from './platform-events.public.dto';
import { PlatformEventsPublicService } from './platform-events.public.service';

export const PLATFORM_EVENTS_BODY_SCHEMA = Joi.object({
  item_ids: Joi.array().items(Joi.string().min(1)).min(1).max(MAX_ASKED_ITEMS),
  subject: Joi.object({
    class: Joi.string(),
    hw_type: Joi.string(),
    subsystem: Joi.string(),
  }).min(1),
  type: Joi.string().min(1),
  from: Joi.number().integer().min(0),
  to: Joi.number().integer().min(0),
  match: Joi.array().items(Joi.object({
    column: Joi.string().min(1).required(),
    values: Joi.array().items(Joi.string()).min(1).max(MAX_MATCH_VALUES).required(),
  })).min(1).max(5),
  text: Joi.string().min(1).max(200),
  order: Joi.string().valid(...PLATFORM_EVENT_ORDERS),
  facets: Joi.boolean(),
  count: Joi.boolean(),
  page: Joi.number().integer().min(1),
  limit: Joi.number().integer().min(1).max(MAX_PAGE_LIMIT),
}).oxor('item_ids', 'subject').and('from', 'to');

@ApiTags('PublicPlatformEvents')
@Controller('api/public/v1/platform_events')
export class PlatformEventsPublicController {
  constructor(private readonly service: PlatformEventsPublicService) {}

  @ApiOperation({ summary: "Events the devices reported themselves, as NG keeps them in its event tables, for the objects the caller may see" })
  @ApiResponse({ status: HttpStatus.OK })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'An asked object the caller may not see, or one NG does not know' })
  @Post()
  async query(@Req() request: Request, @Body(new JoiValidationPipe(PLATFORM_EVENTS_BODY_SCHEMA)) body: PlatformEventsRequest): Promise<{ statusCode: number; data: PlatformEventsData }> {
    const caller = await requirePublicCaller(request);
    return { statusCode: HttpStatus.OK, data: await this.service.query(caller, body || {}) };
  }
}
