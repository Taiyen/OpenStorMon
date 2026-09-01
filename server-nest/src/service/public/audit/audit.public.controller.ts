import { Controller, HttpStatus, Get, HttpException, Query } from '@nestjs/common';
import { ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuditService } from '@xormon/service/audit/audit.service';
import { AuditItemResponseDTO } from '@xormon/common/auditResponse.dto';

@ApiTags('PublicAudit')
@ApiQuery({
  name: 'start',
  description: 'Start timestamp (seconds since epoch)',
  required: true,
  type: Number,
})
@ApiQuery({
  name: 'end',
  description: 'End timestamp (seconds since epoch)',
  required: true,
  type: Number,
})
@ApiResponse({
  status: HttpStatus.OK,
  description: 'Successful response with audit items',
  type: AuditItemResponseDTO,
})
@ApiResponse({
  status: HttpStatus.BAD_REQUEST,
  description: 'start and end timestamp must be specified',
})
@Controller('api/public/v1/audit')
export class AuditPublicController {
  constructor(private readonly auditService: AuditService) {}

  @Get('/')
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
        ip: row.ip ? row.ip : undefined
      };
    });

    return {
      statusCode: HttpStatus.OK,
      data: items,
    };
  }
}
