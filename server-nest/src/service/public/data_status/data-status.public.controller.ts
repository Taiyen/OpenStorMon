import { Body, Controller, HttpStatus, Post, Req, UsePipes } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import * as Joi from 'joi';
import { JoiValidationPipe } from '@xormon/pipe/joiValidation.pipe';
import { pagesOfIds } from '../common/object-pages-by-id';
import { requirePublicCaller } from '../common/public-caller';
import { DataStatusPublicService, DataStatusRequest, DataStatusRow } from './data-status.public.service';

const BODY_SCHEMA = Joi.object({
  item_ids: Joi.array().items(Joi.string().min(1)).min(1).max(50).optional(),
  start: Joi.number().optional(),
  end: Joi.number().optional(),
  problems_only: Joi.boolean().optional(),
});

@ApiTags('PublicDataStatus')
@Controller('api/public/v1/data_status')
export class DataStatusPublicController {
  constructor(private readonly dataStatusPublicService: DataStatusPublicService) {}

  @ApiOperation({
    summary: 'Whether NG collects the asked objects (or every connection the caller may see): the connection, its connection '
      + 'and data state with NG\'s reason, its outages overlapping start..end (ms), its last successful collection and runs',
  })
  @ApiResponse({ status: HttpStatus.OK })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'An asked object the caller may not see' })
  @Post()
  @UsePipes(new JoiValidationPipe(BODY_SCHEMA))
  async read(@Req() request: Request, @Body() body: DataStatusRequest): Promise<{ statusCode: number; data: DataStatusRow[] }> {
    const caller = await requirePublicCaller(request);
    const rows = await this.dataStatusPublicService.read(caller, body || {});
    // the objects a row names (the one its state is recorded for, the devices) get their UI page, read once
    const pages = await pagesOfIds(rows.flatMap((row) => [row.recorded_for?.item_id, ...(row.devices ?? []).map((device) => device.item_id)]));
    const data = rows.map((row) => ({
      ...row,
      recorded_for: row.recorded_for ? { ...row.recorded_for, ui_path: pages.get(row.recorded_for.item_id) ?? null } : row.recorded_for,
      devices: (row.devices ?? []).map((device) => ({ ...device, ui_path: pages.get(device.item_id) ?? null })),
    }));
    return { statusCode: HttpStatus.OK, data };
  }
}
