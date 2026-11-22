import { Body, Controller, Delete, Get, HttpException, HttpStatus, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IMetric } from '@dto/architecture.dto';
import { CreateDeviceGroupHwAlertingBody, DeviceGroup, DeviceGroupResponseDTO, DeviceGroupsResponseDTO, UpdateDeviceGroupHwAlertingBody } from '@dto/deviceGroupHwAlerting.dto';
import { HwEventsHistoryDTO } from '@dto/healthStatus.dto';
import { MailGroupsResponseDTO } from '@dto/mailGroup.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { AlertingGroup } from '@entity/alertingGroup.entity';
import { CustomGroup } from '@entity/customGroup.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { XormonException } from '@xormon/exception/xormon.exception';
import { UserModifyGuard } from '@xormon/guard/userModify.guard';
import { MailService } from '@xormon/mail/mail.service';
import { Request } from 'express';
import { Any, In } from 'typeorm';
import { Transactional } from 'typeorm-transactional';
import { AlertLevel } from '@dto/alerting.dto';
import {
  AlertGroupFullAlert,
  AlertHistoryDTO,
  AlertingIntegrationDTO,
  AlertingIntegrationsDTO,
  AlertingIntegrationTestResponse,
  AlertOverlimitItemsDTO,
  AlertsResponseDTO,
  AnomalyAlertsResponseDTO,
  AnomalyCheckBody,
  CreateAlertGroupDTO,
  CreateAnomalyAlertGroupDTO,
  CreatePingAlertGroupDTO,
  PingAlertsResponseDTO,
  SaveAlertingIntegration,
  AlertingDetectionCapabilityBox,
  AlertActivityDTO,
  AlertActivity,
  CreatePredictiveAlertGroupDTO,
  PredictiveAlertsResponseDTO
} from '../../common/alerting.dto';
import { BasicResponseDTO } from '../../common/basicResponse.dto';
import { SaveZabbixIntegration, ZabbixIntegrationDTO, ZabbixIntegrationsDTO } from '@dto/zabbix.dto';
import { ItemGroupWrapper } from '../custom_group/ItemGroupWrapper';
import { addRootParent, ObjectItemToArchItem } from '../metrics/Definitions';
import { User } from '../users/User';
import { AlertingService } from './alerting.service';
import { pingMetric } from '@common/elements/alert.elements';
import { AlertType } from '@const/alerting.constants';
import { ServiceNowHandler } from './serviceNow.handler';
import { ZabbixHandler } from './zabbix.handler';
import { Settings } from '../configuration/Settings';
import { URL } from '../menu/menu/URL';

import { RequestBuilder, RequestMethod } from '@xormon/request/request.builder';
import { PROTO } from '@common/hostcfgs/hostcfgData.types';
import { PM } from '@xormon/service/configuration/PM';
import { BOX_TYPE } from '@const/pageResponse.constants';
import { HtmlTextBox } from '@dto/pageResponse.dto';
import { Audit } from '@xormon/service/configuration/Audit';
import { AuditEvent, auditEventId } from '@entity/auditEvent.entity';
import { CustomGroupWrapper } from "../custom_group/CustomGroupWrapper";
import { SingleTimeRangeGraphResponseDTO, StateTimelineResponseDTO } from '@dto/pageResponse.dto';
import { AlertingGroupAndMetricsTimelineBuilder, AlertingItemTimelineBuilder, buildAlertingItemGraphBox } from '../menu/menu/AlertingTimelineBuilder';

@ApiTags('Alerting')
@ApiBearerAuth()
@Controller('api/alerting')
@UseGuards(UserModifyGuard)
export class AlertingController {
  private log = AlertingService.logger;

  constructor(
    private readonly alertingService: AlertingService,
    private readonly mailService: MailService,
    private readonly serviceNowHandler: ServiceNowHandler,
    private readonly zabbixHandler: ZabbixHandler
  ) { }

  /** return alerts */
  @Get('v1/alertGroups')
  async getAlerts(@Req() request: Request): Promise<AlertsResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    const alertGroups = await this.alertingService.getAlertingGroups(user.user_id, user.groups.map(g => g.group_id), AlertType.PERFORMANCE);

    return {
      statusCode: HttpStatus.OK,
      data: await this.alertingService.transformAlertGroup(alertGroups, user.user_id)
    };
  }

  /** return alerts */
  @Get('v1/anomalyAlertGroups')
  async getAnomalyAlertGroups(@Req() request: Request): Promise<AnomalyAlertsResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    const alertGroups = await this.alertingService.getAlertingGroups(user.user_id, user.groups.map(g => g.group_id), AlertType.ANOMALY);

    return {
      statusCode: HttpStatus.OK,
      data: await this.alertingService.transformAlertGroup(alertGroups, user.user_id)
    };
  }

  /** return alerts */
  @Get('v1/predictiveAlertGroups')
  async getPredictiveAlertGroups(@Req() request: Request): Promise<PredictiveAlertsResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    const alertGroups = await this.alertingService.getAlertingGroups(user.user_id, user.groups.map(g => g.group_id), AlertType.PREDICTIVE);

    return {
      statusCode: HttpStatus.OK,
      data: await this.alertingService.transformAlertGroup(alertGroups, user.user_id)
    };
  }


  /** Check detection capability of analyzer service
   * - service is running under pm2 - indication of internal error / installation issue
   * - Python requirements check - installation
   *
   * TODO: move it elsewhere, separate analyzer state describing service
   */
  @Get('v1/analyzerCheck')
  async checkAnalyzerStatus(): Promise<{
    statusCode: HttpStatus,
    message: string,
    data: AlertingDetectionCapabilityBox,
  }> {

    const analyzerHelpLink = "https://xormon.com/Enhanced-Predictions-troubleshooting.php";

    const service = await PM.describeService('analyzer');
    if (!(service && service.active)) {
      return {
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        message: `Analyzer is not running!`,
        data: {
          detectionCapable: false,
          box: {
            type: BOX_TYPE.HtmlTextBox,
            html: `Analyzer is not running! OpenStorMon might be restarting or service requirements are not met, in which case follow <a href=${analyzerHelpLink}>upstream troubleshooting</a>.`,
          } as HtmlTextBox
        }
      };
    }

    try {
      // use status field in body
      const analyzerStatusResponse = await RequestBuilder.simpleRequest({
        protocol: PROTO.HTTP,
        url: "http://127.0.0.1:3020/analyzer/detectionCapabilityCheck",
        timeout: 1000,
        method: RequestMethod.GET,
      }, false);

      if (analyzerStatusResponse.statusCode === 200) {
        if (JSON.parse(analyzerStatusResponse.body).status === 1) {
          return {
            statusCode: HttpStatus.OK,
            message: "Analyzer is detection capable.",
            data: {
              detectionCapable: true,
              box: {
                type: BOX_TYPE.HtmlTextBox,
                html: `Analyzer is detection capable. Detection service requirements are not met. Please reinstall Python venv following <a href=${analyzerHelpLink}>troubleshooting</a>.`,
              } as HtmlTextBox
            }
          };
        } else {
          return {
            statusCode: HttpStatus.OK,
            message: "Analyzer service is not capable of anomaly detection / predictive alerting.",
            data: {
              detectionCapable: false,
              box: {
                type: BOX_TYPE.HtmlTextBox,
                html: `Analyzer service is not capable of anomaly detection / predictive alerting. Please install required packages following <a href=${analyzerHelpLink}>troubleshooting</a>.`,
              } as HtmlTextBox
            }
          };
        }
      } else {
        return {
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          message: "Analyzer does not respond properly!",
          data: {
            detectionCapable: false,
            box: {
              type: BOX_TYPE.HtmlTextBox,
              html: `Analyzer does not respond properly! Please follow <a href=${analyzerHelpLink}>troubleshooting</a>.`
            } as HtmlTextBox
          }
        };
      }
    }
    catch (e) {
      return {
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        message: "Analyzer does not respond properly! Processing Error.",
        data: {
          detectionCapable: false,
          box: {
            type: BOX_TYPE.HtmlTextBox,
            html: `Analyzer does not respond properly! Processing Error. Please follow <a href=${analyzerHelpLink}>troubleshooting</a>.`
          } as HtmlTextBox
        }
      };
    }

  }

  /** return alerts */
  @Get('v1/pingAlertGroups')
  async getPingAlertGroups(@Req() request: Request): Promise<PingAlertsResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    const alertGroups = await this.alertingService.getAlertingGroups(user.user_id, user.groups.map(g => g.group_id), AlertType.PING);

    return {
      statusCode: HttpStatus.OK,
      data: await this.alertingService.transformAlertGroup(alertGroups, user.user_id)
    };
  }

  @Post('v1/alertGroups')
  async saveAlertGroups(@Req() request: Request, @Body() alertGroupsDto: CreateAlertGroupDTO[]): Promise<AlertsResponseDTO> {
    return this.saveAlertGroupsGeneric(request, alertGroupsDto, AlertType.PERFORMANCE) as Promise<AlertsResponseDTO>;
  }

  @Post('v1/anomalyAlertGroups')
  async saveAnomalyAlertGroups(@Req() request: Request, @Body() alertGroupsDto: CreateAnomalyAlertGroupDTO[]): Promise<AnomalyAlertsResponseDTO> {
    return this.saveAlertGroupsGeneric(request, alertGroupsDto, AlertType.ANOMALY) as Promise<AnomalyAlertsResponseDTO>;
  }

  @Post('v1/pingAlertGroups')
  async savePingAlertGroups(@Req() request: Request, @Body() alertGroupsDto: CreatePingAlertGroupDTO[]): Promise<PingAlertsResponseDTO> {
    const user = await User.getUserByRequest(request);
    return this.saveAlertGroupsGeneric(request, alertGroupsDto, AlertType.PING) as Promise<PingAlertsResponseDTO>;
  }

  @Post('v1/predictiveAlertGroups')
  async savePredictiveAlertGroups(@Req() request: Request, @Body() alertGroupsDto: CreatePredictiveAlertGroupDTO[]): Promise<PredictiveAlertsResponseDTO> {
    return this.saveAlertGroupsGeneric(request, alertGroupsDto, AlertType.PREDICTIVE) as Promise<PredictiveAlertsResponseDTO>;
  }

  @Post('v1/anomaly/check')
  async anomaliesCheck(@Body() anomalyCheckBody: AnomalyCheckBody): Promise<BasicResponseDTO> {
    const result = await this.alertingService.anomaliesCheck(anomalyCheckBody);
    return {
      data: result,
      statusCode: HttpStatus.OK
    };
  }

  async saveAlertGroupsGeneric(request: Request, alertGroupsDto: CreateAlertGroupDTO[] | CreateAnomalyAlertGroupDTO[] | CreatePingAlertGroupDTO[] | CreatePredictiveAlertGroupDTO[], alertType: AlertType):
    Promise<AlertsResponseDTO | AnomalyAlertsResponseDTO | PingAlertsResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (alertGroupsDto.find(ag => ag.custom_group_id)) {
      let customGroups = await getDataSource().getRepository(CustomGroup).findBy({ custom_group_id: In(alertGroupsDto.map(ag => ag.custom_group_id)) });
      for (const alertGroupDto of alertGroupsDto) {
        const customGroup = customGroups.find(cg => cg.custom_group_id === alertGroupDto.custom_group_id);
        if (customGroup) {
          if (['storage', 'san', 'lan'].includes(customGroup.class)) {
            alertGroupDto.class = customGroup.class;
          } else {
            alertGroupDto.hw_type = customGroup.hw_type;
          }
        }
      }
    }

    const filtered = await this.alertingService.filterAlertGroups(alertGroupsDto, user.user_id, user.groups.map(g => g.group_id), alertType);

    let message: string;
    if (filtered.length !== alertGroupsDto.length) {

      if (filtered.length === 0) {
        throw new XormonException("Alert groups were not saved based on the license limit", HttpStatus.PAYMENT_REQUIRED);
      }

      message = "Some alert groups were not saved based on the license limit";
      alertGroupsDto = filtered;
    }

    let savedIds: string[] = [];
    try {
      savedIds = await this.alertingService.saveAlertingGroups(alertGroupsDto, user, alertType);
      if (savedIds) {
        const savedAlert = await this.alertingService.getAlertingGroupsByIds(savedIds);
        if (savedAlert) {
          if (savedAlert[0].alertType === 'performance') {
            Audit.log(request, auditEventId.ALERT_ADD, alertGroupsDto[0].label, user.user_id);
          }
          if (savedAlert[0].alertType === 'ping') {
            Audit.log(request, auditEventId.PING_ALERT_GROUP_ADD, savedAlert[0].label, user.user_id);
          }
        }
      }
    } catch (e) {
      this.log.error('[saveAlertGroups] error:', e);
      throw new XormonException("an error occurred while saving the alert", HttpStatus.BAD_REQUEST, e.detail || e.message);
    }

    // get saved data with relations
    const alertingGroups = await this.alertingService.getAlertingGroupsByIds(savedIds);

    return {
      statusCode: HttpStatus.OK,
      data: await this.alertingService.transformAlertGroup(alertingGroups, user.user_id),
      message: message
    };
  }

  async genericPutAlertGroup(
    request: Request,
    alert_group_id: string,
    alert_group: CreateAlertGroupDTO[] | CreateAnomalyAlertGroupDTO[] | CreatePingAlertGroupDTO[] | CreatePredictiveAlertGroupDTO[],
    alertType: AlertType
  ): Promise<AlertGroupFullAlert[]> {
    const user = await User.getUserByRequest(request, true);

    const result = await this.alertingService.saveAlertingGroups(alert_group, user, alertType);
    const alertingGroups = await this.alertingService.getAlertingGroupsByIds(result);

    if (result) {
      if (alertType === 'performance') {
        Audit.log(request, auditEventId.ALERT_EDIT, alert_group[0].label, user.user_id);
      }
      if (alertType === 'ping') {
        Audit.log(request, auditEventId.PING_ALERT_GROUP_EDIT, alert_group[0].label, user.user_id);
      }
    }

    return await this.alertingService.transformAlertGroup(alertingGroups, user.user_id);
  }

  @Transactional()
  @Put('v1/alert_group/:alert_group_id')
  async updateAlertGroup(@Req() request: Request,
    @Param('alert_group_id') alert_group_id: string,
    @Body() alert_group: CreateAlertGroupDTO): Promise<AlertsResponseDTO> {
    return {
      data: await this.genericPutAlertGroup(request, alert_group_id, [alert_group], AlertType.PERFORMANCE),
      statusCode: HttpStatus.OK
    };
  }

  @Transactional()
  @Put('v1/anomaly_alert_group/:alert_group_id')
  async updateAnomalyAlertGroup(@Req() request: Request,
    @Param('alert_group_id') alert_group_id: string,
    @Body() alert_group: CreateAlertGroupDTO): Promise<BasicResponseDTO> {
    return {
      data: await this.genericPutAlertGroup(request, alert_group_id, [alert_group], AlertType.ANOMALY),
      statusCode: HttpStatus.OK
    };
  }

  @Transactional()
  @Put('v1/ping_alert_group/:alert_group_id')
  async updatePingAlertGroup(@Req() request: Request,
    @Param('alert_group_id') alert_group_id: string,
    @Body() alert_group: CreatePingAlertGroupDTO): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request);
    return {
      data: await this.genericPutAlertGroup(request, alert_group_id, [alert_group], AlertType.PING),
      statusCode: HttpStatus.OK
    };
  }

  @Transactional()
  @Put('v1/predictive_alert_group/:alert_group_id')
  async updatePredictiveAlertGroup(@Req() request: Request,
    @Param('alert_group_id') alert_group_id: string,
    @Body() alert_group: CreatePredictiveAlertGroupDTO): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request);
    return {
      data: await this.genericPutAlertGroup(request, alert_group_id, [alert_group], AlertType.PREDICTIVE),
      statusCode: HttpStatus.OK
    };
  }

  @Delete('v1/alertGroups')
  async deleteAlertGroups(@Req() request, @Body() alertGroupIds: string[]): Promise<BasicResponseDTO> {
    const alertGroups = await this.alertingService.getAlertingGroupsByIds(alertGroupIds);
    const deleted = await this.alertingService.deleteAlertingGroups(alertGroupIds);
    const user = await User.getUserByRequest(request);

    if (deleted.affected > 0) {
      Audit.log(request, alertGroups[0].alertType === 'performance' ? auditEventId.ALERT_DELETE : auditEventId.PING_ALERT_GROUP_DELETE, alertGroups[0].label, user.user_id);
    }
    return {
      statusCode: HttpStatus.OK
    };
  }

  /** return mail groups from hw alerting */
  @Get('v1/hw/emails')
  async getHwAlertingEmails(): Promise<MailGroupsResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: (await this.alertingService.getHwAlertingEmails()).map(mailGroup => {
        return mailGroup._mail_group;
      })
    };
  }

  /** update hw alerting email groups */
  @Put('v1/hw/emails')
  async updateHwAlertingEmails(@Body() mailGroupIds: number[]): Promise<BasicResponseDTO> {
    const saved = await this.alertingService.updateHwAlertingEmails(mailGroupIds);
    if (saved.length !== mailGroupIds.length) {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'error during mail saving',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    return {
      statusCode: HttpStatus.OK,
      message: "mail groups updated"
    };
  }

  /** test email */
  @Get('v1/hw/test')
  async testHwAlertingEmails(): Promise<BasicResponseDTO> {
    const mailGroups = await this.alertingService.getHwAlertingEmails();
    if (mailGroups.length === 0) {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'no mail groups configured',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    let mails = [];
    mailGroups.forEach(mailGroup => {
      mails = mails.concat(mailGroup._mail_group.mails);
    });

    try {
      await this.mailService.verifyTransport();
      await this.mailService.send(mails, "Test e-mail", "Test email from the OpenStorMon monitoring system");
    } catch (e) {
      this.log.error("[MailTest]", e);
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: e.message,
          error: e.message,
        },
        HttpStatus.BAD_REQUEST
      );
    }
    return {
      statusCode: HttpStatus.OK,
      message: "test email sent"
    };
  }

  @Get('v1/hw/deviceGroups')
  async getDeviceGroups(@Req() request: Request): Promise<DeviceGroupsResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    const deviceGroups: DeviceGroup[] = await this.alertingService.getDeviceGroups(user.user_id, user.groups.map(g => g.group_id));

    return {
      statusCode: HttpStatus.OK,
      data: deviceGroups
    };
  }

  @Post('v1/hw/deviceGroups')
  async createDeviceGroups(@Req() request: Request, @Body() deviceGroupHwAlertingBody: CreateDeviceGroupHwAlertingBody): Promise<DeviceGroupResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    /*if (!(await this.alertingService.checkDeviceGroupLimits(user.user_id))) {
      throw new XormonException("HW Event was not saved based on the license limit (maximum of 3)", HttpStatus.PAYMENT_REQUIRED);
    }*/
    const savedHwEventDeviceGroup = await this.alertingService.createDeviceGroups(deviceGroupHwAlertingBody, user.user_id);
    if (savedHwEventDeviceGroup) {
      Audit.log(request, auditEventId.HW_EVENT_ADD, deviceGroupHwAlertingBody.label, user.user_id);
    }
    return {
      statusCode: HttpStatus.OK,
      data: savedHwEventDeviceGroup
    };
  }

  @Post('v1/hw/deviceGroups/enableDisable')
  async enableDisableDeviceGroup(@Req() request: Request, @Body() body: { device_group_id: string, enable: boolean; }): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    const updated = await this.alertingService.enableDisableDeviceGroup(body.device_group_id, body.enable, user.user_id, user.groups.map(g => g.group_id));

    if (updated) {
      const deviceGroupUpdated = await this.alertingService.getDeviceGroupById(body.device_group_id);
      Audit.log(request, auditEventId.HW_EVENT_EDIT, deviceGroupUpdated.label, user.user_id);
      return {
        statusCode: HttpStatus.OK,
        message: "device group updated"
      };
    }
    throw new XormonException("no device group updated", HttpStatus.BAD_REQUEST);
  }

  @Put('v1/hw/deviceGroups')
  async updateDeviceGroup(@Req() request: Request, @Body() deviceGroupHwAlertingBody: UpdateDeviceGroupHwAlertingBody): Promise<DeviceGroupResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    const groupIds = user.groups.map(g => g.group_id);
    /*if (!(await this.alertingService.checkDeviceGroupUpdateLimts(userId))) {
      throw new XormonException("HW Event was not updated based on the license limit (maximum of 3), please delete HW Events over limit.", HttpStatus.PAYMENT_REQUIRED);
    }*/
    const deviceGroup = await this.alertingService.getDeviceGroupById(deviceGroupHwAlertingBody.device_group_id);
    if (!deviceGroup) {
      throw new XormonException("Device group not found", HttpStatus.NOT_FOUND);
    }
    const isOwner = deviceGroup.user_id === user.user_id && !deviceGroup.group_id;
    const isSharedWithUserGroup = deviceGroup.group_id && groupIds.includes(deviceGroup.group_id);
    if (!isOwner && !isSharedWithUserGroup) {
      throw new XormonException("You are not authorized to update this device group", HttpStatus.UNAUTHORIZED);
    }
    const updated = await this.alertingService.updateDeviceGroup(deviceGroupHwAlertingBody);
    if (updated.success) {
      Audit.log(request, auditEventId.HW_EVENT_EDIT, deviceGroupHwAlertingBody.label, user.user_id);
      return {
        statusCode: HttpStatus.OK,
        message: 'device group updated',
        data: updated.device_group
      };
    } else {
      throw new XormonException('An error occurred while updating the device group', HttpStatus.NOT_MODIFIED);
    }
  }

  @Delete('v1/hw/deviceGroups/:deviceGroupId')
  async deleteDeviceGroupById(@Req() request: Request, @Param('deviceGroupId') deviceGroupId: string): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    const deviceGroupToDelete = await this.alertingService.getDeviceGroupById(deviceGroupId);
    const deleted = await this.alertingService.deleteDeviceGroup(deviceGroupId, user.user_id, user.groups.map(g => g.group_id));
    if (deleted) {
      Audit.log(request, auditEventId.HW_EVENT_DELETE, deviceGroupToDelete.label, user.user_id);
      return {
        statusCode: HttpStatus.OK,
        message: "device group deleted"
      };
    }
    throw new XormonException("no device group deleted", HttpStatus.BAD_REQUEST);
  }
  @Get('v1/history')
  async history(@Req() request: Request, @Query('from') from: Date, @Query('to') to: Date): Promise<AlertHistoryDTO> {
    const user = await User.getUserByRequest(request, true);
    const history = await this.alertingService.getAlertingHistory(user.user_id, user.groups.map(g => g.group_id), from, to);

    const metricsMapping: { [alerting_group_id: string]: IMetric[]; } = {};
    const promiseMetricsMapping: { [alerting_group_id: string]: Promise<IMetric[]>; } = {};
    const alertingGroupMapping: { [agId: string]: AlertingGroup; } = {};
    for (const historyItem of history) {
      alertingGroupMapping[historyItem.alerting_group_id] = historyItem._alerting_group;
    }
    for (const alertingGroupId in alertingGroupMapping) {
      const alertingGroup = alertingGroupMapping[alertingGroupId];
      if (alertingGroup.custom_group_id) {
        promiseMetricsMapping[alertingGroup.alerting_group_id] = CustomGroupWrapper.getMetrics(alertingGroup.custom_group_id);
      } else {
        promiseMetricsMapping[alertingGroup.alerting_group_id] = ItemGroupWrapper.getMetrics(alertingGroup.item_group_id, 'alerting');
      }
    }
    for (const alertingGroupId in alertingGroupMapping) {
      const alertingGroup = alertingGroupMapping[alertingGroupId];
      metricsMapping[alertingGroup.alerting_group_id] = [...await promiseMetricsMapping[alertingGroup.alerting_group_id], pingMetric];
    }

    return {
      statusCode: HttpStatus.OK,
      data: history.map(h => {
        const metric = metricsMapping[h._alerting_group.alerting_group_id].find(m => m.metric === h.metric);
        return {
          alerting_history_id: h.alerting_history_id,
          alerting_group_id: h.alerting_group_id,
          alerting_group_label: h._alerting_group.label,
          alerting_group_alert_type: h._alerting_group.alertType,
          group_label: h._alerting_group._group
            ? h._alerting_group._group.name
            : null,
          group_id: h._alerting_group._group
            ? h._alerting_group._group.group_id
            : null,
          metric: metric || {
            metric: h.metric,
            label: h.metric,
            shortcut: null,
            unit: null,
            defaultPrefix: null,
            defaultPrecision: 0
          },
          limit: h.limit,
          level: h.level,
          targets: [...new Set(h.targets)],
          triggered: h.triggeredAt.toISOString(),
          items: [],
          count: h.count
        };
      })
    };
  }

  /** Combined group + per-metric timeline: one StateTimelineBox with the group row on top, metric rows under it. */
  @Post('v1/alertGroups/:alertingGroupId/timeline')
  async getAlertGroupTimeline(@Req() request: Request, @Param('alertingGroupId') alertingGroupId: string, @Body() body: { start?: number; end?: number; }): Promise<StateTimelineResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    await this.alertingService.getAuthorizedAlertingGroup(alertingGroupId, user.user_id, user.groups.map(g => g.group_id));

    const builder = new AlertingGroupAndMetricsTimelineBuilder()
      .setAlertingGroupId(alertingGroupId)
      .setApiUrl(request.url)
      .setTimezone(request.headers['x-timezone'] as string)
      .setLazy(false);
    if (body.start && body.end) {
      builder.setStartEnd(body.start * 1000, body.end * 1000);
    }

    return {
      statusCode: HttpStatus.OK,
      data: await builder.build()
    };
  }

  @Post('v1/alertGroups/:alertingGroupId/timeline/items')
  async getAlertGroupItemsTimeline(@Req() request: Request, @Param('alertingGroupId') alertingGroupId: string, @Body() body: { metric: string; level?: AlertLevel; start?: number; end?: number; }): Promise<StateTimelineResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    await this.alertingService.getAuthorizedAlertingGroup(alertingGroupId, user.user_id, user.groups.map(g => g.group_id));

    const builder = new AlertingItemTimelineBuilder()
      .setAlertingGroupId(alertingGroupId)
      .setMetric(body.metric)
      .setApiUrl(request.url)
      .setTimezone(request.headers['x-timezone'] as string)
      .setLazy(false);
    if (body.level) {
      builder.setLevel(body.level);
    }
    if (body.start && body.end) {
      builder.setStartEnd(body.start * 1000, body.end * 1000);
    }

    return {
      statusCode: HttpStatus.OK,
      data: await builder.build()
    };
  }

  @Post('v1/alertGroups/:alertingGroupId/timeline/items/graph')
  async getAlertGroupItemGraph(@Req() request: Request, @Param('alertingGroupId') alertingGroupId: string, @Body() body: { itemId: string; metric: string; level?: AlertLevel; start: number; end: number; }): Promise<SingleTimeRangeGraphResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    await this.alertingService.getAuthorizedAlertingGroup(alertingGroupId, user.user_id, user.groups.map(g => g.group_id));

    const box = await buildAlertingItemGraphBox(alertingGroupId, body.itemId, body.metric, body.level ?? null, body.start, body.end);

    return {
      statusCode: HttpStatus.OK,
      data: box
    };
  }

  @Get('v1/activity')
  async activity(@Req() request: Request): Promise<AlertActivityDTO> {
    const user = await User.getUserByRequest(request, true);
    let activity: AlertActivity[] = await this.alertingService.getAlertingActivity(user.user_id, user?.groups.map(g => g.group_id));

    return {
      statusCode: HttpStatus.OK,
      data: activity
    };
  }

  @Get('v1/history/items/:alerting_history_id')
  async historyItems(@Req() request: Request, @Param('alerting_history_id') alerting_history_id: string): Promise<AlertOverlimitItemsDTO> {
    const h_items = await this.alertingService.getAlertingHistoryItems(alerting_history_id);
    const itemsWithParents = await this.alertingService.mapAgentAlertingHistoryItemsUrls(addRootParent(
      ObjectItemToArchItem(
        h_items.map(i => i._item),
      )
    ));
    const overlimitPerId: { [itemId: string]: string; } = {};
    h_items.forEach(i => {
      overlimitPerId[i.item_id] = i.overlimit;
    });
    return {
      statusCode: HttpStatus.OK,
      data: itemsWithParents.map(i => {
        return {
          item_id: i.item_id,
          label: i.label,
          root_parent: i.root_parent,
          overlimit: overlimitPerId[i.item_id] || '',
          url: i.url ? i.url : URL.generate(i.hw_type, i.subsystem, i.item_id),
          root_parent_url: i.root_parent ? URL.generate(i.root_parent.hw_type, i.root_parent.subsystem, i.root_parent.item_id) : null,
        };
      })
    };
  }

  @Post('v1/integrations')
  async saveIntegration(@Req() request: Request, @Body() alertingIntegration: SaveAlertingIntegration): Promise<AlertingIntegrationDTO> {
    const user = await User.getUserByRequest(request);
    return {
      statusCode: HttpStatus.CREATED,
      data: await this.alertingService.saveAlertingIntegration(alertingIntegration, user.user_id)
    };
  }

  @Get('v1/integrations')
  async getAllIntegrations(@Req() request: Request, @Query('type') alertType: string): Promise<AlertingIntegrationsDTO> {
    const user = await User.getUserByRequest(request, true);
    const integrations = await this.alertingService.getAllIntegrations(user.user_id, user.groups.map(g => g.group_id));

    // get integrations based on type or get all
    const filteredIntegrations = integrations.filter(integration => {
      if (alertType === 'normal') {
        return integration.body && Object.keys(integration.body).length > 0;
      } else if (alertType === 'hw') {
        return integration.body2 && Object.keys(integration.body2).length > 0;
      }
      return true;
    });

    return {
      statusCode: HttpStatus.OK,
      data: filteredIntegrations,
    };
  }

  @Delete('v1/integrations/:alertingIntegrationId')
  async deleteIntegration(@Req() request: Request, @Param('alertingIntegrationId') alertingIntegrationId: string): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    const deleted = await this.alertingService.deleteIntegration(alertingIntegrationId, user.user_id, user.groups.map(g => g.group_id));

    if (deleted) {
      return {
        statusCode: HttpStatus.OK,
        message: "Integration deleted successfully"
      };
    }
    throw new XormonException("no integration deleted", HttpStatus.BAD_REQUEST);
  }

  @Put('v1/integrations/:alertingIntegrationId')
  async updateIntegration(
    @Param('alertingIntegrationId') alertingIntegrationId: string,
    @Body() updateData: SaveAlertingIntegration,
    @Req() request: Request
  ): Promise<AlertingIntegrationDTO> {
    const user = await User.getUserByRequest(request, true);
    const updatedIntegration = await this.alertingService.updateIntegration(alertingIntegrationId, updateData, user.user_id, user.groups.map(g => g.group_id));

    return {
      statusCode: HttpStatus.OK,
      data: updatedIntegration,
    };
  }

  @Post('v1/integrations/:alertingIntegrationId/test')
  async testIntegration(
    @Param('alertingIntegrationId') alertingIntegrationId: string
  ): Promise<AlertingIntegrationTestResponse> {
    try {
      const integration = await this.alertingService.getIntegrationById(alertingIntegrationId);
      if (!integration) {
        throw new XormonException(
          `Integration not found with id: ${alertingIntegrationId}`,
          HttpStatus.NOT_FOUND
        );
      }

      const response = await this.alertingService.testIntegration(integration);
      return {
        statusCode: HttpStatus.OK,
        message: response.success ? "Integration test was successful" : "Integration test failed",
        data: response
      };
    } catch (error) {
      throw error instanceof XormonException
        ? error
        : new XormonException(
          error.message,
          HttpStatus.BAD_REQUEST
        );
    }
  }

  @Post('v1/hwevent/:id/test')
  async testHwEvent(@Param('id') hwEventId: string, @Req() request: Request) {

    await this.alertingService.testHwEvent(hwEventId);

    return {
      statusCode: HttpStatus.OK,
      message: "Hw event test was successful"
    };
  }

  @Get('v1/test-servicenow')
  async testServiceNow(): Promise<BasicResponseDTO> {
    try {
      const settings = await Settings.get({
        keys: [
          'SERVICENOW_INSTANCE',
          'SERVICENOW_USER',
          'SERVICENOW_PASS',
          'SERVICENOW_CUSTOM',
          'SERVICENOW_PROXY',
          'SERVICENOW_PROXY_HOST',
          'SERVICENOW_PROXY_PORT',
          'SERVICENOW_PROXY_USER',
          'SERVICENOW_PROXY_PASS',
          'SERVICENOW_PROXY_SSL',
        ]
      });

      if (!settings.SERVICENOW_INSTANCE || !settings.SERVICENOW_USER || !settings.SERVICENOW_PASS) {
        throw new XormonException(
          'ServiceNow settings are not configured',
          HttpStatus.BAD_REQUEST,
          'Please check your settings.'
        );
      }

      const result = await this.serviceNowHandler.testServiceNow(settings);

      if (!result.success) {
        throw new XormonException('ServiceNow test failed', HttpStatus.BAD_REQUEST, result.message);
      }

      return {
        statusCode: HttpStatus.OK,
        message: result.message
      };
    } catch (error) {
      throw error instanceof XormonException
        ? error
        : new XormonException('ServiceNow test failed', HttpStatus.INTERNAL_SERVER_ERROR, error.message);
    }
  }

  @Get('v1/hwevent/history')
  async getHwEventHistory(@Req() request: Request, @Query('from') from: Date, @Query('to') to: Date): Promise<HwEventsHistoryDTO> {
    const user = await User.getUserByRequest(request, true);
    const history = this.alertingService.mappingHwEventHistoryTriggers(
      await this.alertingService.getHwEventHistoryTriggers(from, to),
      user
    );

    return {
      statusCode: HttpStatus.OK,
      data: history
    };
  }


  @Post('v1/alert/test/:id')
  async testAlert(@Param('id') alertId: string,) {
    await this.alertingService.runAlert(alertId);
  }

  @Post('v1/runping')
  async getPingStatus() {
    this.alertingService.getPingStatus();
  }

  // Zabbix
  @Get('v1/zabbix-integrations')
  async getZabbixIntegrations(@Req() request: Request): Promise<ZabbixIntegrationsDTO> {
    const user = await User.getUserByRequest(request, true);
    const data = await this.alertingService.getZabbixIntegrations(user.user_id, user.groups.map(g => g.group_id));
    return { statusCode: HttpStatus.OK, data };
  }

  @Get('v1/zabbix-integration/:zabbixIntegrationId')
  async getZabbixIntegration(
    @Param('zabbixIntegrationId') zabbixIntegrationId: string,
  ): Promise<ZabbixIntegrationDTO> {
    const integration =
      await this.alertingService.getZabbixIntegration(zabbixIntegrationId);

    return {
      statusCode: HttpStatus.OK,
      data: integration,
    };
  }

  @Post('v1/zabbix-integration')
  async saveZabbixIntegration(@Req() request: Request, @Body() zabbixIntegration: SaveZabbixIntegration): Promise<ZabbixIntegrationDTO> {
    const user = await User.getUserByRequest(request);
    return {
      statusCode: HttpStatus.CREATED,
      message: 'Zabbix integration created successfully',
      data: await this.alertingService.saveZabbixIntegration(zabbixIntegration, user.user_id)
    };
  }

  @Put('v1/zabbix-integration/:zabbixIntegrationId')
  async updateZabbixIntegration(
    @Param('zabbixIntegrationId') zabbixIntegrationId: string,
    @Body() updateData: SaveZabbixIntegration,
    @Req() request: Request
  ): Promise<ZabbixIntegrationDTO> {
    const user = await User.getUserByRequest(request, true);
    const updatedIntegration = await this.alertingService.updateZabbixIntegration(zabbixIntegrationId, updateData, user.user_id, user.groups.map(g => g.group_id));
    return {
      statusCode: HttpStatus.OK,
      message: 'Zabbix integration updated successfully',
      data: updatedIntegration,
    };
  }

  @Delete('v1/zabbix-integration/:zabbixIntegrationId')
  async deleteZabbixIntegration(@Req() request: Request, @Param('zabbixIntegrationId') zabbixIntegrationId: string): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    const deleted = await this.alertingService.deleteZabbixIntegration(zabbixIntegrationId, user.user_id, user.groups.map(g => g.group_id));

    if (deleted) {
      return {
        statusCode: HttpStatus.OK,
        message: "Zabbix integration deleted successfully"
      };
    }
    throw new XormonException("no zabbix integration deleted", HttpStatus.BAD_REQUEST);
  }

  @Post('v1/zabbix-integration/:zabbixIntegrationId/test')
  async testZabbixIntegration(
    @Param('zabbixIntegrationId') zabbixIntegrationId: string
  ): Promise<BasicResponseDTO> {
    try {
      const integration = await this.alertingService.getZabbixIntegration(zabbixIntegrationId);
      if (!integration) {
        throw new XormonException(
          `Zabbix integration not found with id: ${zabbixIntegrationId}`,
          HttpStatus.NOT_FOUND
        );
      }

      await this.zabbixHandler.testZabbixIntegration({
        alerting_integration_id: integration.zabbix_integration_id,
        label: integration.label,
        zabbix_host: integration.zabbix_host,
        zabbix_port: integration.zabbix_port,
        zabbix_server: integration.zabbix_server,
        zabbix_key: integration.zabbix_key
      });

      return {
        statusCode: HttpStatus.OK,
        message: "Test alert sent to Zabbix successfully"
      };
    } catch (error) {
      throw error instanceof XormonException
        ? error
        : new XormonException(
          error.message,
          HttpStatus.BAD_REQUEST
        );
    }
  }



}
