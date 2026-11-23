import { Body, Controller, HttpStatus, Post, Req, UsePipes } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { JoiValidationPipe } from '@xormon/pipe/joiValidation.pipe';
import { Request } from 'express';
import * as Joi from 'joi';
import { withObjectPage } from '../common/object-pages';
import { requirePublicCaller } from '../common/public-caller';
import { AdvisorPublicService, PublicAdvisorData, PublicAdvisorRequest } from './advisor.public.service';

const BODY_SCHEMA = Joi.object({
  hw_type: Joi.string().required(),
  kind: Joi.string().valid('vm', 'server', 'node', 'pool').required(),
  window: Joi.string().valid('day', 'week', 'month').optional(),
  item_ids: Joi.array().items(Joi.string(), Joi.number()).optional(),
  names: Joi.array().items(Joi.string().min(1)).optional(),
});

@ApiTags('PublicAdvisor')
@Controller('api/public/v1/advisor')
export class AdvisorPublicController {
  constructor(private readonly advisorPublicService: AdvisorPublicService) {}

  @ApiOperation({ summary: 'Right-sizing rows the Advisor page already computes' })
  @Post()
  @UsePipes(new JoiValidationPipe(BODY_SCHEMA))
  async query(@Req() request: Request, @Body() body: PublicAdvisorRequest): Promise<{ statusCode: number; data: PublicAdvisorData }> {
    const caller = await requirePublicCaller(request);
    const data = await this.advisorPublicService.query(caller, body);
    // each row ends with its object's UI page: the rows are objects of the asked platform and kind
    const items = await withObjectPage(data.items, (item) => ({ item_id: item.item_id, hw_type: data.hw_type, subsystem: data.kind }));
    return {
      statusCode: HttpStatus.OK,
      data: { ...data, items },
    };
  }
}
