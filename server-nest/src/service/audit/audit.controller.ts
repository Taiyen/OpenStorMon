import { Controller, Get, HttpException, HttpStatus, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuditItemResponseDTO } from '@xormon/common/auditResponse.dto';
import { AuditService } from './audit.service';

@ApiTags('Search')
@ApiBearerAuth()
@Controller('api/audit')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get('v1/')
  async audit(@Query('start') start: number, @Query('end') end: number): Promise<AuditItemResponseDTO> {
    if (!start || !end) {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'start and end timestamp must be specified',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const rows = await this.auditService.getAuditByTime(start, end);
    const items = rows.map((row) => {
      return {
        user: row.user.username + ' (' + row.user.user_id + ')',
        time: row.time.toISOString(),
        event: row._event.text,
        affected: row.affected ? row.affected : undefined,
        ip: row.ip ? row.ip : undefined,
        category: row._event.category
      };
    });

    return {
      statusCode: HttpStatus.OK,
      data: items,
    };
  }
}
