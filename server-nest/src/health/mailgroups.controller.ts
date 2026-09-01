import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Post,
  UseGuards
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AdminModifyGuard } from '@xormon/guard/adminModify.guard';
import { HealthMonitorEmail } from '../entity/healthMonitorEmail.entity';
import {
  HealthServiceStatus,
  HealthStatusResponse,
  HealthMailGroupsResponseDTO,
  MailGroupsPayload,
  MailGroupIdArrayDTO,
  HealthMonitorSettings,
} from '../common/healthMonitor.dto';

@ApiTags('Health')
@ApiBearerAuth()
@Controller('api/health/mailgroups')
export class MailGroupsController {
  constructor(
    @InjectRepository(HealthMonitorEmail) private emailsRepository: Repository<HealthMonitorEmail>,
  ) {}

  @ApiOperation({
    summary: 'Fetches mail groups for health monitor emails'
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: HealthMailGroupsResponseDTO,
    description: 'The mail groups',
  })
  @Get()
  async getMailGroups() {
    const data = await this.emailsRepository.find({
      relations: {
        _mail_group: true,
      },
    });
    return {
      statusCode: HttpStatus.OK,
      data,
    };
  }

  @ApiOperation({
    summary: 'Adds mail groups for health monitor emails'
  })
  @ApiResponse({
    status: HttpStatus.OK,
    type: MailGroupIdArrayDTO,
    description: 'Newly added mail groups',
    // example: [1, 2],
  })
  @ApiBody({
    description: 'Mail groups to add',
    type: MailGroupsPayload,
    // example: {mail_groups: [1, 2, 42, 666, 1337]},
  })
  @Post()
  @UseGuards(AdminModifyGuard)
  async addMailGroups(@Body() body: { mail_groups: number[]}) {
    const { mail_groups } = body;
    const added = [];
    for (const mg of mail_groups) {
      try {
        await this.emailsRepository.save({ mail_group_id: mg });
        added.push(mg);
      } catch (ignore) {}
    }
    return {
      statusCode: HttpStatus.OK,
      data: added,
    };
  }
  @ApiOperation({
    summary: 'Removes mail groups for health monitor emails'
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'On success',
  })
  @ApiBody({
    description: 'Mail groups to remove',
    type: MailGroupsPayload,
    // example: {mail_groups: [1, 2, 42, 666, 1337]},
  })
  @Delete()
  @UseGuards(AdminModifyGuard)
  async removeMailGroups(@Body() body: { mail_groups: number[]}) {
    const { mail_groups } = body;
    for (const mg of mail_groups) {
      await this.emailsRepository.delete({ mail_group_id: mg });
    }
  }
}