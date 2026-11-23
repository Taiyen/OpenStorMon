import { Body, Controller, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { JoiValidationPipe } from '@xormon/pipe/joiValidation.pipe';
import { Request } from 'express';
import * as Joi from 'joi';
import {
  CHANGE_EVENT_KINDS, CHANGE_VIEWS, CHANGES_MAX_LIMIT, ITEM_CREATED, ITEM_DELETED, PublicConfigurationChangesDTO,
  PublicConfigurationChangesRequest,
} from './configuration-changes.public.dto';
import { requirePublicCaller } from '../common/public-caller';
import { ConfigurationChangesPublicService } from './configuration-changes.public.service';

export const MAX_ASKED_IDS = 5000;

// Exactly one way to name the objects; an empty list is refused rather than read as everything.
export const CHANGES_BODY_SCHEMA = Joi.object({
  item_ids: Joi.array().items(Joi.string().min(1)).min(1).max(MAX_ASKED_IDS),
  subject: Joi.object({
    class: Joi.string(),
    hw_type: Joi.string(),
    subsystem: Joi.string(),
  }).min(1),
  all: Joi.boolean().valid(true),
  start: Joi.number().integer().min(0).required(),
  end: Joi.number().integer().min(0).required(),
  properties: Joi.array().items(Joi.string().min(1).invalid(ITEM_CREATED, ITEM_DELETED)).min(1).max(200),
  event_kinds: Joi.array().items(Joi.string().valid(...CHANGE_EVENT_KINDS)).min(1),
  view: Joi.string().valid(...CHANGE_VIEWS),
  limit: Joi.number().integer().min(1).max(CHANGES_MAX_LIMIT),
  cursor: Joi.string().max(4000),
}).xor('item_ids', 'subject', 'all');

@ApiTags('PublicConfigurationChanges')
@Controller('api/public/v1/configuration/changes')
export class ConfigurationChangesPublicController {
  constructor(private readonly service: ConfigurationChangesPublicService) {}

  @ApiOperation({ summary: "Configuration changes NG's Change Tracker recorded, as the caller may see them" })
  @Post()
  async query(@Req() request: Request, @Body(new JoiValidationPipe(CHANGES_BODY_SCHEMA)) body: PublicConfigurationChangesRequest): Promise<PublicConfigurationChangesDTO> {
    const caller = await requirePublicCaller(request);
    return {
      statusCode: HttpStatus.OK,
      data: await this.service.query(caller, body),
    };
  }
}
