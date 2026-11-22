

import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery, ApiResponse, ApiBody } from '@nestjs/swagger';
import { AlertingService } from '../../alerting/alerting.service';
import { AlertGroupStatusResponseDTO, AlertGroupWithItemsResponseDTO, AlertItemsResponseDTO, AlertsOnlyResponseDTO, AlertsResponseDTO, AlertStatusResponseDTO, AlertWithItemsResponseDTO, PublicAlertGroupsDTO } from '@dto/alerting.dto';
import { PublicAlertEventsResponseDTO } from './alert-events.public.dto';
import { JoiValidationPipe } from '@xormon/pipe/joiValidation.pipe';
import { Request } from 'express';
import * as Joi from 'joi';
import { User } from '../../users/User';
import { requirePublicCaller } from '../common/public-caller';
import { AlertEventsPublicService, PublicAlertEventsQuery } from './alert-events.public.service';

const EVENTS_QUERY_SCHEMA = Joi.object({
  from: Joi.string().required(),
  to: Joi.string().required(),
  level: Joi.string().valid('info', 'warning', 'minor', 'major', 'critical', 'undefined').optional(),
  item_ref: Joi.string().optional(),
  item_hw_type: Joi.string().optional(),
  item_subsystem: Joi.string().optional(),
  class: Joi.string().optional(),
  hw_type: Joi.string().optional(),
  subsystem: Joi.string().optional(),
  count: Joi.boolean().truthy('true').falsy('false').optional(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(1000).default(200),
});

export const ACTIVE_QUERY_SCHEMA = EVENTS_QUERY_SCHEMA.fork(['from', 'to'], field => field.forbidden());

@ApiTags('PublicAlerting')
@Controller('api/public/v1/alerting')
export class AlertingPublicController {
  constructor(
    private readonly alertingService: AlertingService,
    private readonly alertEventsPublicService: AlertEventsPublicService,
  ) { }

  async getUserAndGroups(request: Request) {
    const user = await User.getUserByRequest(request, true);
    const groups = user ? user.groups.map(g => g.group_id) : [];
    return { user, groups };
  }

  @ApiOperation({ summary: 'Alert events that fired in a time window, for the groups the apiKey owner may see' })
  @ApiQuery({ name: 'from', required: true, type: String })
  @ApiQuery({ name: 'to', required: true, type: String })
  @ApiQuery({ name: 'level', required: false, type: String })
  @ApiQuery({ name: 'item_ref', required: false, type: String })
  @ApiQuery({ name: 'item_hw_type', required: false, type: String })
  @ApiQuery({ name: 'item_subsystem', required: false, type: String })
  @ApiQuery({ name: 'class', required: false, type: String })
  @ApiQuery({ name: 'hw_type', required: false, type: String })
  @ApiQuery({ name: 'subsystem', required: false, type: String })
  @ApiQuery({ name: 'count', required: false, type: Boolean })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({ status: HttpStatus.OK, type: PublicAlertEventsResponseDTO })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST })
  @ApiResponse({ status: HttpStatus.FORBIDDEN })
  @ApiResponse({ status: HttpStatus.NOT_FOUND })
  @ApiResponse({ status: HttpStatus.CONFLICT })
  @Get('/events')
  async getEvents(
    @Req() request: Request,
    @Query(new JoiValidationPipe(EVENTS_QUERY_SCHEMA)) query: {
      from: string;
      to: string;
      level?: string;
      item_ref?: string;
      item_hw_type?: string;
      item_subsystem?: string;
      class?: string;
      hw_type?: string;
      subsystem?: string;
      count?: boolean;
      page?: number;
      limit?: number;
    },
  ): Promise<PublicAlertEventsResponseDTO> {
    const caller = await requirePublicCaller(request);
    return {
      statusCode: HttpStatus.OK,
      data: await this.alertEventsPublicService.query(caller, query),
    };
  }

  @ApiOperation({ summary: 'Currently active alerts using product repeat-window semantics; excludes historical firings' })
  @Get('/active')
  async getActive(@Req() request: Request,
    @Query(new JoiValidationPipe(ACTIVE_QUERY_SCHEMA)) query: Omit<PublicAlertEventsQuery, 'from' | 'to'>) {
    const caller = await requirePublicCaller(request);
    return { statusCode: HttpStatus.OK, data: await this.alertEventsPublicService.active(caller, query) };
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
