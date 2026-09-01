

import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBody } from '@nestjs/swagger';
import { AlertingService } from '../../alerting/alerting.service';
import { AlertGroupStatusResponseDTO, AlertGroupWithItemsResponseDTO, AlertItemsResponseDTO, AlertsOnlyResponseDTO, AlertsResponseDTO, AlertStatusResponseDTO, AlertWithItemsResponseDTO, PublicAlertGroupsDTO } from '@xormon/common/alerting.dto';
import { Request } from 'express';
import { User } from '../../users/User';

@ApiTags('PublicAlerting')
@Controller('api/public/v1/alerting')
export class AlertingPublicController {
  constructor(
    private readonly alertingService: AlertingService
  ) { }

  async getUserAndGroups(request: Request) {
    const user = await User.getUserByRequest(request, true);
    const groups = user ? user.groups.map(g => g.group_id) : [];
    return { user, groups };
  }

  @ApiOperation({ summary: 'Fetches all alerting configurations' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'List of alerting configurations',
  })
  @Get('/groups')
  async getAlertingConfigurations(@Req() request: Request): Promise<PublicAlertGroupsDTO> {

    const { user, groups } = await this.getUserAndGroups(request);
    const alertGroups = await this.alertingService.getAlertGroupsWithoutSpecs(user.user_id, groups)

    return {
      message: 'Alerting configurations fetched successfully',
      data: alertGroups
    };

  }

  @Get("/alerts/:alertingGroupId")
  async getAlertsByGroup(@Param('alertingGroupId') alerting_group_id: string, @Req() request: Request): Promise<AlertsOnlyResponseDTO> {
    const { user, groups } = await this.getUserAndGroups(request);
    return {
      message: 'Alerts fetched successfully',
      data: await this.alertingService.getAlertsByAlertGroupId(alerting_group_id, user.user_id, groups)
    };

  }

  @Get('/alerts/status/:alertId')
  async getAlertStatus(@Param('alertId') alertId: string, @Req() request: Request): Promise<AlertStatusResponseDTO> {
    const { user, groups } = await this.getUserAndGroups(request);

    return {
      message: 'Alert status fetched successfully',
      data: await this.alertingService.getAlertStatusByAlertId(alertId, user.user_id, groups)
    };
  }

  @Get('/alerts/group/status/:alertingGroupId')
  async getAlertGroupStatus(@Param('alertingGroupId') alerting_group_id: string, @Req() request: Request): Promise<AlertGroupStatusResponseDTO> {
    const { user, groups } = await this.getUserAndGroups(request);

    return {
      message: 'Alert group status fetched successfully',
      data: await this.alertingService.getAlertGroupStatus(alerting_group_id, user.user_id, groups)
    };
  }

  @Get('/groups/alerts/:alertingGroupId')
  async getAlertingGroupWithAlertsActivity(@Param('alertingGroupId') alerting_group_id: string, @Req() request: Request): Promise<AlertGroupWithItemsResponseDTO> {
    const { user, groups } = await this.getUserAndGroups(request);

    const groupWithAlerts = await this.alertingService.getAlertingGroupWithActiveItems(alerting_group_id, user.user_id, groups);
    return {
      message: 'Alerting group with alerts activity fetched successfully',
      data: groupWithAlerts
    };
  }

  @Get('/alerts/items/:alertId')
  async getAlertWithItems(@Param('alertId') alertId: string, @Req() request: Request): Promise<AlertWithItemsResponseDTO> {
    const { user, groups } = await this.getUserAndGroups(request);

    const alertWithItems = await this.alertingService.getAlertWithActiveItems(alertId, user.user_id, groups);
    return {
      message: 'Alert with items fetched successfully',
      data: alertWithItems
    };
  }

  @Get("/items/alert/:alertId")
  async getAlertItems(@Param('alertId') alertId: string, @Req() request: Request): Promise<AlertItemsResponseDTO> {
    const { user, groups } = await this.getUserAndGroups(request);

    const alertItems = await this.alertingService.getAlertActiveItems(alertId, user.user_id, groups);
    return {
      message: 'Alert items fetched successfully',
      data: alertItems
    };
  }
}
