import { Body, Controller, HttpStatus, Post, Req, UsePipes } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import * as Joi from 'joi';
import { JoiValidationPipe } from '@xormon/pipe/joiValidation.pipe';
import { withObjectPage } from '../common/object-pages';
import { requirePublicCaller } from '../common/public-caller';
import { HealthHistoryPublicService, HealthHistoryRequest, HealthHistoryRow } from './health-history.public.service';

const BODY_SCHEMA = Joi.object({
  item_ids: Joi.array().items(Joi.string().min(1)).min(1).max(200).optional(),
  start: Joi.number().optional(),
  end: Joi.number().optional(),
  statuses: Joi.array().items(Joi.string().valid('warning', 'error', 'unknown')).min(1).optional(),
});

@ApiTags('PublicHealthHistory')
@Controller('api/public/v1/health_history')
export class HealthHistoryPublicController {
  constructor(private readonly healthHistoryPublicService: HealthHistoryPublicService) {}

  @ApiOperation({
    summary: 'The health problems NG recorded for the asked objects (or every object the caller may see) overlapping '
      + 'start..end (ms): each period with its state, start, end and NG\'s reason, how many began in the window and how '
      + 'long each state lasted inside it. Read only.',
  })
  @ApiResponse({ status: HttpStatus.OK })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'An asked object the caller may not see' })
  @Post()
  @UsePipes(new JoiValidationPipe(BODY_SCHEMA))
  async read(@Req() request: Request, @Body() body: HealthHistoryRequest): Promise<{ statusCode: number; data: HealthHistoryRow[] }> {
    const caller = await requirePublicCaller(request);
    const rows = await this.healthHistoryPublicService.read(caller, body || {});
    // each row ends with its object's UI page, read once for the answer
    return { statusCode: HttpStatus.OK, data: await withObjectPage(rows, (row) => row) };
  }
}
