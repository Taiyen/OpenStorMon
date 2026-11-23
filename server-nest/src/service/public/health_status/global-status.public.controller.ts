import { Controller, Get, HttpStatus, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import * as Joi from 'joi';
import { JoiValidationPipe } from '@xormon/pipe/joiValidation.pipe';
import { HealthStatus } from '@xormon/service/menu/menu/HealthStatus';
import { requirePublicCaller } from '../common/public-caller';
import { PublicHealthFilters } from './health-rows';
import { GlobalStatusRow, filterGlobalStatusRows, toPublicRows } from './global-status-rows';
import { ObjectPage, withObjectPage } from '../common/object-pages';

const GLOBAL_STATUS_QUERY_SCHEMA = Joi.object({
  hw_type: Joi.string().optional(),
  item_id: Joi.string().optional(),
}).optional();

export type PublicGlobalStatusResponse = {
  statusCode: number;
  /** Each row ends with the UI page of its device (ui_path), null when NG has none. */
  data: (GlobalStatusRow & Partial<ObjectPage>)[];
};

@ApiTags('PublicGlobalStatus')
@Controller('api/public/v1/global_status')
export class GlobalStatusPublicController {
  @ApiOperation({ summary: 'The devices and states of the status page (health, connection, data), one row per status item, with the reason NG gives' })
  @ApiQuery({ name: 'hw_type', required: false, type: String, description: 'A platform, matched exactly, case aside' })
  @ApiQuery({ name: 'item_id', required: false, type: String, description: 'A status item id, matched exactly, case aside' })
  @ApiResponse({ status: HttpStatus.OK })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST })
  @Get('/')
  async list(
    @Req() request: Request,
    @Query(new JoiValidationPipe(GLOBAL_STATUS_QUERY_SCHEMA)) query: PublicHealthFilters = {},
  ): Promise<PublicGlobalStatusResponse> {
    const caller = await requirePublicCaller(request);
    // without groups the status page would fall back to a session user, which an API key has not
    if (!caller.group_ids.length) {
      return { statusCode: HttpStatus.OK, data: [] };
    }
    // no customIDs: that argument skips the access check
    const devices = await new HealthStatus().setAclGroups(caller.group_ids).getGlobalStatus();
    const rows = filterGlobalStatusRows(toPublicRows(devices), query || {});
    // the row's class is the class label, so the page is read by the device's keys alone
    return { statusCode: HttpStatus.OK, data: await withObjectPage(rows, (row) => ({ item_id: row.item_id, hw_type: row.hw_type, subsystem: row.subsystem })) };
  }
}
