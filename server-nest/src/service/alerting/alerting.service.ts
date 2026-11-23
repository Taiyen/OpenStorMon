import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { getRepositoryToken, InjectRepository } from '@nestjs/typeorm';
import { AlertActivity, AlertGroup, AlertGroupFullAlert, AlertGroupWithActiveItems, AlertingIntegration, AlertingIntegrationTest, AlertItem, AlertStatus, AlertWithAlertItems, AnomalyCheckBody, CreateAlertGroupDTO, CreateAnomalyAlertGroupDTO, CreatePingAlertGroupDTO, CreatePredictiveAlertGroupDTO, GetAlert, GetFullAlert, SaveAlertingIntegration } from '@dto/alerting.dto';
import { IMetric, Item } from '@dto/architecture.dto';
import { CreateMailGroupDTO, MailGroup } from '@dto/mailGroup.dto';
import { SaveZabbixAlertIntegrations, SaveZabbixIntegration, ZabbixIntegration as ZabbixIntegrationDTO } from '@dto/zabbix.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { AlertingGroup } from '@entity/alertingGroup.entity';
import { AlertingHwEmail } from '@entity/alertingHwEmail.entity';
import { HwType } from '@entity/hwType.entity';
import { MailGroup as MailGroupEntity } from '@entity/mailGroup.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { User } from '@entity/user.entity';
import { And, Any, Between, In, IsNull, LessThan, MoreThan, Not, Or, Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { CustomGroupWrapper } from '../custom_group/CustomGroupWrapper';
import { ItemGroupWrapper } from '../custom_group/ItemGroupWrapper';
import { License } from '@xormon/config/License';
import { XormonException } from '@xormon/exception/xormon.exception';
import { CreateDeviceGroupHwAlertingBody, DeviceGroup, UpdateDeviceGroupHwAlertingBody } from '@dto/deviceGroupHwAlerting.dto';
import { HwEventDeviceGroup } from '@entity/deviceGroupHwAlerting.entity';
import { ItemGroup } from '@entity/itemGroup.entity';
import { ItemGroup as ItemGroupData, ItemGroupWithLabels } from "@dto/customGroup.dto";
import { HostCfg } from '@entity/hostcfg.entity';
import { addRootParent, findRootSubsystem, findStatusSubsystemsPerHwtype, ObjectItemToArchItem } from '../metrics/Definitions';
import { RequestBuilder, RequestMethod, RequestResponse } from '@xormon/request/request.builder';
import { Item as ItemClass } from "@xormon/service/configuration/Item";

interface UpdateDeviceGroup {
  success: boolean;
  device_group: DeviceGroup;
}
import { LoggerFactory } from '../log/WinstonLogger';
import { AlertingHistory } from '@entity/alertingHistory.entity';
import { AlertingIntegrationAlert } from '@entity/alertingIntegrationAlert.entity';
import { ZabbixIntegrationAlert } from '@entity/zabbixIntegrationAlert.entity';
import { HwEventDeviceGroupIntegration } from '@entity/deviceGroupHwAlertingIntegration.entity';
import { CustomGroup } from '@entity/customGroup.entity';
import { Alerting } from '@entity/alerting.entity';
import { HealthStatusHistory } from '@entity/healthStatusHistory.entity';
import { HwEventsHistory, HwEventTrigger } from '@dto/healthStatus.dto';
import { URL } from '../menu/menu/URL';
import { AlertHandler } from './alert.handler';
import { PingService } from './ping.service';
import { OneMinutePingClasses, OneMinutePingSubsystems, pingMetric } from '@xormon/common/elements/alert.elements';
import { HealthStatus, Status, StatusType } from '@xormon/entity/healthStatus.entity';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { ALERTING_DATA_DELAY_S, ALERTING_FREE_LIMIT, AlertType } from '@xormon/common/constants/alerting.constants';
import { Settings } from '../configuration/Settings';
import { IntegrationSender } from '@xormon/tasks-server/healthStatus.task';
import { MailService } from '@xormon/mail/mail.service';
import { ServiceNowHandler } from './serviceNow.handler';
import { SnmpHandler } from './snmp.handler';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { AlertingHistoryItem } from '@entity/alertingHistoryItem.entity';
import { AgentMapping } from '@entity/agentMapping.entity';
import { PROTO } from "../../common/hostcfgs/hostcfgData.types";
import { ZabbixIntegration } from '@entity/zabbixIntegration.entity';
import { ZabbixHandler } from './zabbix.handler';
import { HwEventDeviceGroupZabbixIntegration } from "../../entity/deviceGroupHwAlertingZabbixIntegration.entity";

interface AlertingHistoryWithCount extends AlertingHistory {
  count?: number;
}

@Injectable()
export class AlertingService {
  static readonly logger = LoggerFactory('alerting-service');

  constructor(
    @InjectRepository(HwType) private hwTypesRepository: Repository<HwType>,
    @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
    @InjectRepository(AlertingGroup) private alertingGroupRepository: Repository<AlertingGroup>,
    @InjectRepository(MailGroupEntity) private mailGroupsRepository: Repository<MailGroupEntity>,
    @InjectRepository(AlertingHwEmail) private alertingHwEmailsRepository: Repository<AlertingHwEmail>,
    @InjectRepository(HwEventDeviceGroup) private hwEventDeviceGroupRepository: Repository<HwEventDeviceGroup>,
    @InjectRepository(User) private userRepository: Repository<User>,
    @InjectRepository(HostCfg) private hostcfgRepository: Repository<HostCfg>,
    @InjectRepository(AlertingHistory) private alertingHistoryRepository: Repository<AlertingHistory>,
    @InjectRepository(AlertingHistoryItem) private alertingHistoryItemRepository: Repository<AlertingHistoryItem>,
    @InjectRepository(ZabbixIntegration) private zabbixIntegrationRepository: Repository<ZabbixIntegration>,
    @InjectRepository(AlertingIntegration) private alertingIntegrationRepository: Repository<AlertingIntegration>,
    @InjectRepository(HealthStatusHistory) private healthStatusHistoryRepository: Repository<HealthStatusHistory>,
    @InjectRepository(HealthStatus) private healthStatusRepository: Repository<HealthStatus>,
    @InjectRepository(ItemProperty) private itemPropertyRepository: Repository<ItemProperty>,
    @InjectRepository(AgentMapping) private agentMappingRepository: Repository<AgentMapping>,
    @InjectRepository(Alerting) private alertingRepository: Repository<Alerting>,
    private alertHandler: AlertHandler,
    private pingService: PingService,
    private mailService: MailService,
    private servicenowHandler: ServiceNowHandler,
    private snmpHandler: SnmpHandler,
    private zabbixHandler: ZabbixHandler
  ) { }

  /* @deprecated use mail groups under configuration */
  async runAlert(alertId: string) {
    return this.alertHandler.checkAlerts(new Date(), alertId);
  }

  /* @deprecated use mail groups under configuration */
  async getMailGroups(): Promise<MailGroupEntity[]> {
    return this.mailGroupsRepository.find({ order: { label: 'ASC' } });
  }

  /* @deprecated use mail groups under configuration */
  async saveMailGroup(mail: CreateMailGroupDTO): Promise<MailGroupEntity> {
    return this.mailGroupsRepository.save(mail);
  }

  /* @deprecated use mail groups under configuration */
  async deleteMailGroup(mail_group_id: number): Promise<boolean> {
    const deleted = await this.mailGroupsRepository.delete({ mail_group_id: mail_group_id });
    return deleted.affected === 1;
  }

  /* @deprecated use mail groups under configuration */
  async updateMailGroup(mail_group_id: number, mail: MailGroup): Promise<boolean> {
    const update = await this.mailGroupsRepository
      .createQueryBuilder()
      .update(MailGroupEntity)
      .set({ label: mail.label, mails: mail.mails })
      .where('mail_group_id = :id', { id: mail_group_id })
      .execute();
    return update.affected === 1 ? true : false;
  }

  async getAlertingGroups(userId: number, groupIds: number[], alertType?: AlertType): Promise<AlertingGroup[]> {
    return this.alertingGroupRepository.find({
      relations: {
        alerts: {
          mail_groups: true,
          _alerting_integrations: {
            _alerting_integration: true
          },
          _zabbix_integrations: {
            _zabbix_integration: true
          },
        },
        _item_group: {
          items: {
            _item: true
          },
          tags: {
            _tag: true
          },
          parents: {
            _item: true
          },
          regex_parents: true,
          parent_tags: {
            _tag: true
          }
        },
        _group: true
      }, where: [{
        alertType: alertType,
        user_id: userId,
        group_id: IsNull(),
      }, {
        alertType: alertType,
        group_id: In(groupIds),
      }]
    });
  }

  async getAlertingGroupsByIds(agIds: string[]): Promise<AlertingGroup[]> {
    return this.alertingGroupRepository.find({
      where: {
        alerting_group_id: In(agIds),
      },
      relations: {
        alerts: {
          mail_groups: true,
          _alerting_integrations: {
            _alerting_integration: true
          },
          _zabbix_integrations: {
            _zabbix_integration: true
          },
        },
        _item_group: {
          items: {
            _item: true
          },
          tags: {
            _tag: true
          },
          parents: {
            _item: true
          },
          regex_parents: true,
          parent_tags: {
            _tag: true
          }
        },
        _group: true
      }
    });
  }

  async saveAlertingGroups(alertGroups: (CreateAlertGroupDTO[] | CreateAnomalyAlertGroupDTO[] | CreatePingAlertGroupDTO[] | CreatePredictiveAlertGroupDTO[]), user: User, alertType: AlertType): Promise<string[]> {

    const savedIds: string[] = [];

    await getDataSource().transaction(async (transactionalEntityManager) => {
      for (const alertGroup of alertGroups) {

        let oldItemGroupId: string = undefined;
        if (alertGroup.alerting_group_id) {
          const beforeUpdate = await this.alertingGroupRepository.findOneBy({ alerting_group_id: alertGroup.alerting_group_id });
          if (beforeUpdate?.item_group_id) {
            oldItemGroupId = beforeUpdate.item_group_id;
          }
        }

        // save item group
        const itemGroupId = !alertGroup.custom_group_id ? await ItemGroupWrapper.saveItemGroup(alertGroup, oldItemGroupId) : null;

        if (alertGroup.alerting_group_id) {
          // update (remove old alerts)
          const savedIds = alertGroup.alerts.filter(alert => alert.alerting_id !== undefined && alert.alerting_id !== null).map(alert => alert.alerting_id);
          if (savedIds.length > 0) {
            await transactionalEntityManager.getRepository(Alerting).delete({
              alerting_group_id: alertGroup.alerting_group_id,
              alerting_id: Not(In(savedIds))
            });
          }
        }

        // alert group id
        const id = alertGroup.alerting_group_id ? alertGroup.alerting_group_id : uuidv4();

        await transactionalEntityManager.getRepository(AlertingGroup).save([{
          alerting_group_id: id,
          label: alertGroup.label,
          item_group_id: itemGroupId || null,
          custom_group_id: alertGroup.custom_group_id ? alertGroup.custom_group_id : null,
          //alerts: alertGroup.alerts,
          class: alertGroup.class,
          hw_type: alertGroup.hw_type,
          subsystem: alertGroup.subsystem,
          disabled: alertGroup.disabled,
          user_id: user.user_id,
          group_id: alertGroup.group_id ? alertGroup.group_id : null,
          alertType: alertType,
          excludeSubnets: alertGroup?.excludeSubnets,
          custom_ips: alertGroup?.custom_ips,
        }]);

        const savedAlerts = await transactionalEntityManager.getRepository(Alerting).save(alertGroup.alerts.map(alert => {
          return {
            ...alert,
            alerting_group_id: id
          };
        }));

        const customIntegrations: AlertingIntegrationAlert[] = [];
        const zabbixIntegrations: ZabbixIntegrationAlert[] = [];
        const alertIds: string[] = [];
        for (const alert of alertGroup.alerts) {
          const savedAlertId = alert.alerting_id
            ? alert.alerting_id
            : savedAlerts.find(a => a.metric === alert.metric && a.alerting_group_id === id && a.limit === alert['limit'])?.alerting_id;
          alertIds.push(savedAlertId);
          if (alert.integrations?.alerting_integration_ids) {
            if (savedAlertId) {
              alert.integrations.alerting_integration_ids.forEach(alerting_integration_id => {
                customIntegrations.push({
                  alerting_integration_id: alerting_integration_id,
                  alerting_id: savedAlertId
                });
              });
            }
          }
          if (alert.integrations?.zabbix_integration_ids) {
            if (savedAlertId) {
              alert.integrations.zabbix_integration_ids.forEach(zabbix_integration_id => {
                zabbixIntegrations.push({
                  zabbix_integration_id: zabbix_integration_id,
                  alerting_id: savedAlertId
                });
              });
            }
          }
        }

        // save custom integrations
        await transactionalEntityManager.getRepository(AlertingIntegrationAlert).delete({
          alerting_id: In(alertIds)
        });
        if (Object.keys(customIntegrations).length >= 1) {
          await transactionalEntityManager.getRepository(AlertingIntegrationAlert).save(customIntegrations);
        }

        // save zabbix
        await transactionalEntityManager.getRepository(ZabbixIntegrationAlert).delete({
          alerting_id: In(alertIds)
        });
        if (Object.keys(zabbixIntegrations).length >= 1) {
          await transactionalEntityManager.getRepository(ZabbixIntegrationAlert).save(zabbixIntegrations);
        }

        savedIds.push(id);
      }
    });

    return savedIds;
  }

  async deleteAlertingGroups(alertGroupIds: string[]) {
    return this.alertingGroupRepository.delete(alertGroupIds);
  }


  getAlertGroupsWithoutSpecs(userId: number, groupIds: number[]): Promise<AlertingGroup[]> {

    const groups = this.alertingGroupRepository.find({
      where: [{
        user_id: userId,
      }, {
        group_id: In(groupIds),
      }],
      relations: {
        alerts: true
      }
    });

    return groups;
  }

  async getAuthorizedAlertingGroup(alerting_group_id: string, user_id: number, group_ids: number[]): Promise<AlertingGroup> {
    const group = await this.alertingGroupRepository.findOne({
      where: [{
        alerting_group_id: alerting_group_id,
        user_id: user_id,
      }, {
        alerting_group_id: alerting_group_id,
        group_id: In(group_ids)
      }]
    });

    if (!group) {
      throw new NotFoundException(new XormonException('Alerting group not found', HttpStatus.NOT_FOUND));
    }

    return group;
  }

  async getAlertsByAlertGroupId(alerting_group_id: string, user_id: number, group_ids: number[]): Promise<Alerting[]> {
    const group = await this.alertingGroupRepository.findOne({
      where: [{
        alerting_group_id: alerting_group_id,
        user_id: user_id,

      }, {
        alerting_group_id: alerting_group_id,
        group_id: In(group_ids)
      }],
      relations: {
        alerts: true
      }
    });

    if (!group) {
      throw new NotFoundException(new XormonException('Alerting group not found', HttpStatus.NOT_FOUND));
    }

    return group.alerts;
  }

  async getAlertStatusByAlertId(alertId: string, user_id: number, group_ids: number[]): Promise<AlertStatus> {
    const alert = await this.alertingRepository.findOne({
      where: [{
        alerting_id: alertId,
        _alerting_group: {
          user_id: user_id,
        }
      }, {
        alerting_id: alertId,
        _alerting_group: {
          group_id: In(group_ids)
        }
      }]
    });

    if (!alert) {
      throw new NotFoundException(new XormonException('Alert not found', HttpStatus.NOT_FOUND));
    }

    return this.transformAlertStatus(alert, await this.getDefaultRepeat());
  }

  async getAlertGroupStatus(alerting_group_id: string, user_id: number, group_ids: number[]): Promise<AlertStatus[]> {
    const group = await this.alertingGroupRepository.findOne({
      where: [{
        alerting_group_id: alerting_group_id,
        user_id: user_id,

      }, {
        alerting_group_id: alerting_group_id,
        group_id: In(group_ids)
      }],
      relations: {
        alerts: true
      }
    });

    if (!group) {
      throw new NotFoundException(new XormonException('Alerting group not found', HttpStatus.NOT_FOUND));
    }
    const defaultRepeat = await this.getDefaultRepeat();
    return group.alerts.map(alert => this.transformAlertStatus(alert, defaultRepeat));
  }

  async getDefaultRepeat(): Promise<number> {
    return +(await Settings.get({ keys: ["ALERTING_REPEAT_TIME"] }, getDataSource())).ALERTING_REPEAT_TIME || 60;
  }

  transformAlertStatus(alert: Alerting, defaultRepeat: number): AlertStatus {
    return alert.triggered ? {
      alerting_id: alert.alerting_id,
      alerting_group_id: alert.alerting_group_id,
      peak: alert.peak,
      limit: alert.limit,
      repeat: alert.repeat,
      metric: alert.metric,
      isAlertActive: this.isAlertTriggered(alert, defaultRepeat),
      lastCheck: new Date(alert.triggered * 1000)
    } : {
      alerting_id: alert.alerting_id,
      alerting_group_id: alert.alerting_group_id,
      peak: alert.peak,
      limit: alert.limit,
      repeat: alert.repeat,
      metric: alert.metric,
      isAlertActive: false,
      lastCheck: null
    };
  }

  async getAlertingGroupWithActiveItems(alerting_group_id: string, user_id: number, group_ids: number[]): Promise<AlertGroupWithActiveItems> {
    const alertGroup = await this.alertingGroupRepository.findOne({
      where: [{
        alerting_group_id: alerting_group_id,
        user_id: user_id,

      }, {
        alerting_group_id: alerting_group_id,
        group_id: In(group_ids)
      }],
      relations: {
        alerts: {
          alerting_launches: {
            _item: true
          }
        },
      }
    });

    if (!alertGroup) {
      throw new NotFoundException(new XormonException('Alerting group not found', HttpStatus.NOT_FOUND));
    }
    const groupAlerts = await Promise.all(alertGroup.alerts.map(alert => this.getAlertWithActiveItems(alert.alerting_id, user_id, group_ids)));
    return {
      alerting_group_id: alertGroup.alerting_group_id,
      label: alertGroup.label,
      class: alertGroup.class,
      hw_type: alertGroup.hw_type,
      subsystem: alertGroup.subsystem,
      disabled: alertGroup.disabled,
      alertType: alertGroup.alertType,
      activeAlertsCount: groupAlerts.filter(a => a.isAlertActive).length,
      alerts: groupAlerts
    };
  }

  async getAlertWithActiveItems(alertId: string, user_id: number, group_ids: number[]): Promise<AlertWithAlertItems> {
    const alert = await this.alertingRepository.findOne({
      where: [{
        alerting_id: alertId,
        _alerting_group: {
          user_id: user_id,
        }
      }, {
        alerting_id: alertId,
        _alerting_group: {
          group_id: In(group_ids)
        }
      }],
      relations: {
        alerting_launches: {
          _item: true
        }
      }
    });
    if (!alert) {
      throw new NotFoundException(new XormonException('Alert not found', HttpStatus.NOT_FOUND));
    }

    const items = await this.getAlertActiveItems(alertId, user_id, group_ids, alert);
    delete alert.alerting_launches;
    return {
      alerting_group_id: alert.alerting_group_id,
      alerting_id: alert.alerting_id,
      metric: alert.metric,
      limit: alert.limit,
      peak: alert.peak,
      repeat: alert.repeat,
      isAlertActive: items.some(i => i.isActive),
      level: alert.level,
      activeItemsCount: items.filter(i => i.isActive).length,
      items: items,
    };
  }

  async getAlertActiveItems(alertId: string, user_id: number, group_ids: number[], _alert?: Alerting): Promise<AlertItem[]> {
    const alert = _alert && _alert?.alerting_launches?.length ? _alert : await this.alertingRepository.findOne({
      where: [{
        alerting_id: alertId,
        _alerting_group: {
          user_id: user_id,
        }
      }, {
        alerting_id: alertId,
        _alerting_group: {
          group_id: In(group_ids)
        }
      }],
      relations: {
        alerting_launches: {
          _item: true
        }
      }
    });
    if (!alert) {
      throw new NotFoundException(new XormonException('Alert not found', HttpStatus.NOT_FOUND));
    }
    const defaultRepeat = await this.getDefaultRepeat();
    const isTriggered = this.isAlertTriggered(alert, defaultRepeat);
    let i = 0;
    if (isTriggered) {
      const items = Array<AlertItem>(alert?.alerting_launches?.length);
      const activeSince = Date.now() - (ALERTING_DATA_DELAY_S + (alert.repeat || defaultRepeat) * 60) * 1000;

      for (const launch of alert?.alerting_launches) {
        // launches are kept after they stop firing, so each object is judged by its own last firing
        const launchedAt = launch.last_triggered_at?.getTime() + ALERTING_DATA_DELAY_S * 1000;
        items[i++] = ({
          item_id: launch.item_id,
          label: launch?._item?.label,
          metric: alert.metric,
          level: alert.level,
          triggered: launchedAt,
          isActive: launchedAt >= activeSince,
          value: launch.value,
          alerting_id: alert.alerting_id,
          alerting_group_id: alert.alerting_group_id
        });
      }
      return items;
    } else {
      return alert.alerting_launches.map(launch => ({
        item_id: launch?.item_id,
        label: launch?._item?.label,
        metric: alert.metric,
        level: alert.level,
        triggered: undefined,
        isActive: false,
        value: "",
        alerting_id: alert.alerting_id,
        alerting_group_id: alert.alerting_group_id
      }));
    }
  }

  isAlertTriggered(alert: Alerting, defaultRepeat: number): boolean {
    return alert.triggered && (alert.triggered + (alert.repeat ? alert.repeat * 60 : defaultRepeat * 60)) > (Date.now() / 1000 - ALERTING_DATA_DELAY_S);
  }

  async getLabel(item_id: string) {
    const device = await this.objectItemsRepository.findOneBy({ item_id: item_id });
    return device ? device.label : "undefined";
  }

  async getHwTypeLabel(hw_type: string) {
    const hwType = await this.hwTypesRepository.findOneBy({ hw_type: hw_type });
    return hwType ? hwType.label : hw_type;
  }

  async getItem(item_id: string) {
    return this.objectItemsRepository.findOneBy({ item_id: item_id });
  }

  async getLabels(item_ids: string[]) {
    const items = await this.objectItemsRepository.findBy({ item_id: In(item_ids) });
    return items.map(item => {
      return {
        uuid: item.item_id,
        label: item.label
      };
    });
  }
  async getHwAlertingEmails() {
    return this.alertingHwEmailsRepository.find({
      relations: {
        _mail_group: true
      }
    });
  }

  async updateHwAlertingEmails(mailGroupIds: number[]) {
    await this.alertingHwEmailsRepository.delete({
      mail_group_id: Not(In(mailGroupIds))
    });
    return await this.alertingHwEmailsRepository.save(mailGroupIds.map(mailGroupId => {
      return {
        mail_group_id: mailGroupId
      };
    }));
  }

  async getDeviceGroupById(deviceGroupId: string): Promise<Partial<HwEventDeviceGroup>> {
    return this.hwEventDeviceGroupRepository.findOne({
      where: { device_group_id: deviceGroupId }
    });
  }

  async getDeviceGroups(userId: number, groupIds: number[]): Promise<DeviceGroup[]> {
    const users = await this.userRepository.find();
    const deviceGroups = await this.hwEventDeviceGroupRepository.find({
      relations: {
        _alerting_integrations: {
          _alerting_integration: true
        },
        _zabbix_integrations: {
          _zabbix_integration: true
        },
        mail_groups: true,
        _hw_type: true,
        _class: true,
        _item_group: {
          items: {
            _item: true
          }
        },
        _group: true,
        _user: true
      },
      where: [
        {
          user_id: userId,
          group_id: IsNull()
        },
        {
          group_id: In(groupIds)
        }
      ],
      order: {
        created_at: 'ASC'
      }
    });

    return deviceGroups.map(deviceGroup => {
      return {
        device_group_id: deviceGroup.device_group_id,
        label: deviceGroup.label,
        class: deviceGroup.class,
        hw_type: deviceGroup.hw_type,
        subsystem: deviceGroup.subsystem,
        enabled: deviceGroup.enabled,
        include_mirrors: deviceGroup.include_mirrors,
        include_snapshots: deviceGroup.include_snapshots,
        created_by: deviceGroup._user ? { user_id: deviceGroup._user.user_id, username: deviceGroup._user.username } : undefined,
        group: deviceGroup._group ? { group_id: deviceGroup._group.group_id, name: deviceGroup._group.name } : undefined,
        items: deviceGroup._item_group.items ? deviceGroup._item_group.items.filter(item => !item.exclude).map(item => {
          return {
            item_id: item.item_id,
            label: item?._item?.label || '',
            hw_type: item?._item?.hw_type || deviceGroup.hw_type,
            className: deviceGroup.class || ''
          };
        }) : [],
        regex: deviceGroup._item_group.regex,
        exclude_items: deviceGroup._item_group.items ? deviceGroup._item_group.items.filter(item => item.exclude).map(item => {
          return {
            item_id: item.item_id,
            label: item?._item?.label || '',
            hw_type: item?._item?.hw_type || deviceGroup.hw_type,
            className: deviceGroup.class || ''
          };
        }) : null,
        exclude_regex: deviceGroup._item_group.exclude_regex ? deviceGroup._item_group.exclude_regex : null,
        mailGroups: deviceGroup.mail_groups ? this.transformMailGroups(deviceGroup.mail_groups, users, userId) : [],
        integrations: !deviceGroup.integrations || Object.keys(deviceGroup.integrations).length === 0
          ? {
            snmp: false,
            servicenow: false,
            alerting_integrations: [],
            zabbix_integrations: []
          }
          : {
            ...deviceGroup.integrations,
            alerting_integrations: deviceGroup._alerting_integrations.map(integration => {
              return {
                label: integration._alerting_integration.label,
                alerting_integration_id: integration.alerting_integration_id
              };
            }),
            zabbix_integrations: deviceGroup._zabbix_integrations?.map(integration => {
              return {
                label: integration._zabbix_integration.label,
                zabbix_integration_id: integration.zabbix_integration_id
              };
            })
          }
      };
    }).sort((a, b) => a?.label?.localeCompare(b.label));
  }

  async isUserInAdminGroup(userId): Promise<boolean> {
    const user = await this.userRepository.findOne({
      relations: {
        groups: true
      },
      where: {
        user_id: userId
      }
    });
    if (user) {
      return user.groups.some(group => group.name === 'Admin');
    }
    return false;
  }

  async checkDeviceGroupLimits(user_id: number): Promise<boolean> {
    return await License.hasAnyValid() || (await this.hwEventDeviceGroupRepository.countBy({ user_id }) < ALERTING_FREE_LIMIT);
  }

  async checkDeviceGroupUpdateLimts(user_id: number): Promise<boolean> {
    return await License.hasAnyValid() || (await this.hwEventDeviceGroupRepository.countBy({ user_id }) <= ALERTING_FREE_LIMIT);
  }

  async createDeviceGroups(deviceGroupObject, userId: number): Promise<DeviceGroup> {
    const itemGroupDataObject = new ItemGroupData();
    if (deviceGroupObject.regex) {
      itemGroupDataObject.regex = deviceGroupObject.regex;
    } else {
      itemGroupDataObject.item_ids = deviceGroupObject.items;
    }

    if (deviceGroupObject.exclude_regex || deviceGroupObject.exclude_items) {
      itemGroupDataObject.exclude = {
        regex: deviceGroupObject.exclude_regex,
        item_ids: deviceGroupObject.exclude_items
      };
    }
    const itemGroupId = await ItemGroupWrapper.saveItemGroup(itemGroupDataObject);
    const deviceGroup = await this.hwEventDeviceGroupRepository.create({
      label: deviceGroupObject.label,
      class: deviceGroupObject.class,
      hw_type: deviceGroupObject.hw_type,
      subsystem: findRootSubsystem(deviceGroupObject.class, deviceGroupObject.hw_type),
      enabled: true,
      user_id: userId,
      group_id: deviceGroupObject.group_id ? deviceGroupObject.group_id : null,
      item_group_id: itemGroupId,
      mail_groups: await this.mailGroupsRepository.find({ where: { mail_group_id: In(deviceGroupObject.mail_groups) }, relations: { created_by: true } }),
      integrations: {
        snmp: deviceGroupObject.integrations.snmp,
        servicenow: deviceGroupObject.integrations.servicenow
      },
      include_mirrors: deviceGroupObject.include_mirrors,
      include_snapshots: deviceGroupObject.include_snapshots
    });
    await this.hwEventDeviceGroupRepository.save(deviceGroup);

    const customIntegrations: HwEventDeviceGroupIntegration[] = [];
    if (deviceGroupObject.integrations?.alerting_integration_ids) {
      deviceGroupObject.integrations.alerting_integration_ids.forEach(alerting_integration_id => {
        customIntegrations.push({
          alerting_integration_id: alerting_integration_id,
          device_group_id: deviceGroup.device_group_id
        });
      });
    }
    const zabbixIntegrations: HwEventDeviceGroupZabbixIntegration[] = [];
    if (deviceGroupObject.integrations?.zabbix_integration_ids) {
      deviceGroupObject.integrations.zabbix_integration_ids.forEach(zabbix_integration_id => {
        zabbixIntegrations.push({
          zabbix_integration_id: zabbix_integration_id,
          device_group_id: deviceGroup.device_group_id
        });
      });
    }

    if (Object.keys(customIntegrations).length >= 1) {
      await getDataSource().getRepository(HwEventDeviceGroupIntegration).save(customIntegrations);
    }

    if (Object.keys(zabbixIntegrations).length >= 1) {
      await getDataSource().getRepository(HwEventDeviceGroupZabbixIntegration).save(zabbixIntegrations);
    }

    const deviceGroupWithIntegrations = await this.hwEventDeviceGroupRepository.findOne({
      relations: {
        _alerting_integrations: {
          _alerting_integration: true
        },
        _zabbix_integrations: {
          _zabbix_integration: true
        },
        mail_groups: {
          created_by: true
        }
      }, where: {
        device_group_id: deviceGroup.device_group_id
      }
    });

    const creator = await this.userRepository.findOneBy({ user_id: userId });
    const group = deviceGroupObject.group_id ? await getDataSource().getRepository('Group').findOneBy({ group_id: deviceGroupObject.group_id }) : null;

    return {
      device_group_id: deviceGroup.device_group_id,
      label: deviceGroup.label,
      class: deviceGroup.class,
      hw_type: deviceGroup.hw_type,
      subsystem: deviceGroup.subsystem,
      enabled: deviceGroup.enabled,
      include_mirrors: deviceGroup.include_mirrors,
      include_snapshots: deviceGroup.include_snapshots,
      created_by: creator ? { user_id: creator.user_id, username: creator.username } : undefined,
      group: group ? { group_id: group.group_id, name: group.name } : undefined,
      mailGroups: deviceGroup.mail_groups.map(mailGroup => {
        return {
          mail_group_id: mailGroup.mail_group_id,
          label: mailGroup.label,
          mails: mailGroup.mails,
          user_id: mailGroup.created_by.user_id,
          username: mailGroup.created_by.username,
          group_id: mailGroup.group_id
        };
      }),
      integrations: !deviceGroup.integrations || Object.keys(deviceGroup.integrations).length === 0
        ? {
          snmp: false,
          servicenow: false,
          alerting_integrations: [],
          zabbix_integrations: []
        }
        : {
          ...deviceGroup.integrations,
          alerting_integrations: deviceGroupWithIntegrations._alerting_integrations.map(integration => {
            return {
              label: integration._alerting_integration.label,
              alerting_integration_id: integration.alerting_integration_id
            };
          }),
          zabbix_integrations: deviceGroupWithIntegrations._zabbix_integrations?.map(integration => {
            return {
              label: integration._zabbix_integration.label,
              zabbix_integration_id: integration.zabbix_integration_id
            };
          }) || []
        }
    };
  }

  async deleteDeviceGroup(deviceGroupId: string, userId: number, groupIds: number[]): Promise<boolean> {
    const result = await getDataSource().transaction(async (transactionalEntityManager) => {
      const hwEventDeviceGroup = await transactionalEntityManager.getRepository(HwEventDeviceGroup).findOneBy([
        { device_group_id: deviceGroupId, user_id: userId, group_id: IsNull() },
        { device_group_id: deviceGroupId, group_id: In(groupIds) }
      ]);
      if (!hwEventDeviceGroup) {
        return false;
      }
      await transactionalEntityManager.getRepository(HwEventDeviceGroup).delete(deviceGroupId);
      await transactionalEntityManager.getRepository(ItemGroup).delete(hwEventDeviceGroup.item_group_id);
      return true;
    });
    return result;
  }

  async enableDisableDeviceGroup(deviceGroupId: string, enable: boolean, user_id: number, groupIds: number[]): Promise<boolean> {
    const deviceGroup = await this.hwEventDeviceGroupRepository.findOneBy([
      { device_group_id: deviceGroupId, user_id: user_id, group_id: IsNull() },
      { device_group_id: deviceGroupId, group_id: In(groupIds) }
    ]);
    if (!deviceGroup) {
      return false;
    }
    const updateResult = await this.hwEventDeviceGroupRepository
      .createQueryBuilder()
      .update(HwEventDeviceGroup)
      .set({ enabled: enable })
      .where('device_group_id = :id', { id: deviceGroupId })
      .execute();
    return updateResult.affected === 1 ? true : false;
  }

  async updateDeviceGroup(deviceGroupHwAlerting: Partial<UpdateDeviceGroupHwAlertingBody>): Promise<UpdateDeviceGroup> {
    const itemGroupDataObject = new ItemGroupData();
    if (deviceGroupHwAlerting.regex) {
      itemGroupDataObject.regex = deviceGroupHwAlerting.regex;
    } else {
      itemGroupDataObject.item_ids = deviceGroupHwAlerting.items;
    }

    if (deviceGroupHwAlerting.exclude_regex) {
      itemGroupDataObject.exclude = {
        regex: deviceGroupHwAlerting.exclude_regex,
      };
    } else if (deviceGroupHwAlerting.exclude_items) {
      itemGroupDataObject.exclude = {
        item_ids: deviceGroupHwAlerting.exclude_items
      };
    }
    const hwEventDeviceGroup = await this.hwEventDeviceGroupRepository.findOneBy({ device_group_id: deviceGroupHwAlerting.device_group_id });
    const itemGroupId = await ItemGroupWrapper.saveItemGroup(itemGroupDataObject);
    const deviceGroup = await this.hwEventDeviceGroupRepository.create({
      label: deviceGroupHwAlerting.label,
      class: deviceGroupHwAlerting.class,
      hw_type: deviceGroupHwAlerting.hw_type,
      enabled: deviceGroupHwAlerting.enabled,
      user_id: deviceGroupHwAlerting.user_id,
      group_id: deviceGroupHwAlerting.group_id ? deviceGroupHwAlerting.group_id : null,
      item_group_id: itemGroupId,
      mail_groups: deviceGroupHwAlerting.mail_groups ? await this.mailGroupsRepository.findBy({ mail_group_id: In(deviceGroupHwAlerting.mail_groups) }) : [],
      integrations: deviceGroupHwAlerting.integrations,
      include_mirrors: deviceGroupHwAlerting.include_mirrors,
      include_snapshots: deviceGroupHwAlerting.include_snapshots
    });
    let transactionSuccess = false;
    let deviceGroupUpdatedWithRelations;
    await getDataSource().transaction(async (transactionalEntityManager) => {
      await transactionalEntityManager.getRepository(HwEventDeviceGroup).delete(deviceGroupHwAlerting.device_group_id);
      await transactionalEntityManager.getRepository(ItemGroup).delete(hwEventDeviceGroup.item_group_id);
      const savedDeviceGroup = await this.hwEventDeviceGroupRepository.save(deviceGroup);
      if (savedDeviceGroup) {
        transactionSuccess = true;
        deviceGroupUpdatedWithRelations = await this.hwEventDeviceGroupRepository.findOne({
          relations: {
            _alerting_integrations: {
              _alerting_integration: true
            },
            _zabbix_integrations: {
              _zabbix_integration: true
            },
            mail_groups: {
              created_by: true
            },
            _group: true,
            _user: true,
            /* _hw_type: true,
            _class: true, */
            _item_group: {
              items: {
                _item: true
              }
            }
          },
          where: { device_group_id: deviceGroup.device_group_id }
        });
      }
    });

    const customIntegrations: HwEventDeviceGroupIntegration[] = [];
    if (deviceGroupHwAlerting.integrations?.alerting_integration_ids) {
      deviceGroupHwAlerting.integrations.alerting_integration_ids.forEach(alerting_integration_id => {
        customIntegrations.push({
          alerting_integration_id: alerting_integration_id,
          device_group_id: deviceGroup.device_group_id
        });
      });
    }

    const zabbixIntegrations: HwEventDeviceGroupZabbixIntegration[] = [];
    if (deviceGroupHwAlerting.integrations?.zabbix_integration_ids) {
      deviceGroupHwAlerting.integrations.zabbix_integration_ids.forEach(zabbix_integration_id => {
        zabbixIntegrations.push({
          zabbix_integration_id: zabbix_integration_id,
          device_group_id: deviceGroup.device_group_id
        });
      });
    }

    if (Object.keys(customIntegrations).length >= 1) {
      await getDataSource().getRepository(HwEventDeviceGroupIntegration).save(customIntegrations);
    }

    if (Object.keys(zabbixIntegrations).length >= 1) {
      await getDataSource().getRepository(HwEventDeviceGroupZabbixIntegration).save(zabbixIntegrations);
    }

    deviceGroupUpdatedWithRelations.mail_groups = deviceGroupHwAlerting.mail_groups ? deviceGroupHwAlerting.mail_groups.map(id => {
      return deviceGroupUpdatedWithRelations.mail_groups.find(group => group.mail_group_id === id);
    }) : null;

    return {
      success: transactionSuccess,
      device_group: {
        device_group_id: deviceGroupUpdatedWithRelations.device_group_id,
        label: deviceGroupUpdatedWithRelations.label,
        class: deviceGroupUpdatedWithRelations.class,
        hw_type: deviceGroupUpdatedWithRelations.hw_type,
        enabled: deviceGroupUpdatedWithRelations.enabled,
        include_mirrors: deviceGroupUpdatedWithRelations.include_mirrors,
        include_snapshots: deviceGroupUpdatedWithRelations.include_snapshots,
        created_by: deviceGroupUpdatedWithRelations._user ? { user_id: deviceGroupUpdatedWithRelations._user.user_id, username: deviceGroupUpdatedWithRelations._user.username } : undefined,
        group: deviceGroupUpdatedWithRelations._group ? { group_id: deviceGroupUpdatedWithRelations._group.group_id, name: deviceGroupUpdatedWithRelations._group.name } : undefined,
        mailGroups: deviceGroupUpdatedWithRelations.mail_groups ? deviceGroupUpdatedWithRelations.mail_groups.map(mailGroup => {
          return {
            mail_group_id: mailGroup.mail_group_id,
            label: mailGroup.label,
            mails: mailGroup.mails,
            user_id: mailGroup.created_by.user_id,
            username: mailGroup.created_by.username,
            group_id: mailGroup.group_id
          };
        }) : [],
        regex: deviceGroupUpdatedWithRelations._item_group.regex,
        items: deviceGroupUpdatedWithRelations._item_group.items.map(item => {
          return {
            item_id: item.item_id,
            label: item?._item?.label || '',
            hw_type: item?._item?.hw_type || deviceGroupUpdatedWithRelations.hw_type,
            className: deviceGroupUpdatedWithRelations.class || ''
          };
        }),
        integrations: !deviceGroupUpdatedWithRelations.integrations || Object.keys(deviceGroupUpdatedWithRelations.integrations).length === 0
          ? {
            snmp: false,
            servicenow: false
          }
          : {
            ...deviceGroupUpdatedWithRelations.integrations,
            alerting_integrations: deviceGroupUpdatedWithRelations._alerting_integrations.map(integration => {
              return {
                label: integration._alerting_integration.label,
                alerting_integration_id: integration.alerting_integration_id
              };
            })
          }
      }
    };
  }

  async filterAlertGroups(alertGroups: (CreateAlertGroupDTO[] | CreateAnomalyAlertGroupDTO[] | CreatePingAlertGroupDTO[] | CreatePredictiveAlertGroupDTO[]), userId: number, groupIds: number[], alertType: AlertType): Promise<CreateAlertGroupDTO[] | CreateAnomalyAlertGroupDTO[] | CreatePingAlertGroupDTO[] | CreatePredictiveAlertGroupDTO[]> {
    const isFree = !(await License.hasAnyValid());
    if (isFree) {
      const alerts = await this.getAlertingGroups(userId, groupIds, alertType);
      let newAlerts = alertGroups.filter(alert => !alert.alerting_group_id);
      if (alerts.length >= 3 && newAlerts.length >= 1) {
        throw new XormonException(`You can only have 3 ${alertType} alert groups in free version`, HttpStatus.PAYMENT_REQUIRED);
      }

      const maxNew = 3 - alerts.length;
      if (maxNew <= 0) {
        newAlerts = [];
      } else {
        newAlerts = newAlerts.slice(0, maxNew);
      }

      alertGroups = alertGroups
        .filter(alertGroup => alertGroup.alerting_group_id)
        .concat(newAlerts) as any;
    } else {
      let technologies: string[] = [];
      const alerts = await this.getAlertingGroups(userId, groupIds, alertType);
      for (const alert of [...alerts, ...alertGroups]) {
        if (alert.class && !technologies.includes(alert.class)) {
          technologies.push(alert.class);
        }
        if (alert.hw_type && !technologies.includes(alert.hw_type)) {
          technologies.push(alert.hw_type);
        }
      }

      let isLicensed: { [technology: string]: boolean; } = {};
      for (const technology of technologies) {
        isLicensed[technology] = await License.checkTechnology(technology);
      }

      const unlicensedSaved = alerts.filter(alert => !(isLicensed[alert.class] || isLicensed[alert.hw_type]));
      const newAlerts = alertGroups.filter(alert => !alert.alerting_group_id);
      const licensedNew = newAlerts.filter(alert => isLicensed[alert.class] || isLicensed[alert.hw_type]);
      let unlicensedNew = newAlerts.filter(alert => !(isLicensed[alert.class] || isLicensed[alert.hw_type]));


      const maxNew = 3 - unlicensedSaved.length;
      if (maxNew <= 0) {
        unlicensedNew = [];
      } else {
        unlicensedNew = unlicensedNew.slice(0, maxNew);
      }

      alertGroups = alertGroups
        .filter(alertGroup => alertGroup.alerting_group_id)
        .concat(licensedNew)
        .concat(unlicensedNew) as any;
    }

    if (alertGroups.some(ag => 'limit' in ag)) {
      return alertGroups as CreateAlertGroupDTO[];
    } else {
      return alertGroups as CreateAnomalyAlertGroupDTO[];
    }

  }

  transformMailGroups(mailGroups: MailGroup[], users: User[], userId: number): MailGroup[] {
    for (const mailGroup of mailGroups) {
      // bad type, entity vs dto mismatch
      if (mailGroup["created_by"]) {
        mailGroup.username = mailGroup["created_by"].username;
      } else {
        const user = users.find(u => u.user_id === mailGroup.user_id);
        mailGroup.username = user?.username;
      }

      //if (mailGroup.user_id !== userId) {
      //  const user = users.find(u => u.user_id === mailGroup.user_id);
      //  mailGroup.username = user.username;
      //  //mailGroup.label = `${mailGroup.label} (${user.username})`;
      //}
    }
    return mailGroups;
  }

  async transformAlertGroup(alertGroups: AlertingGroup[], userId: number): Promise<AlertGroupFullAlert[]> {
    const users = await getDataSource().getRepository(User).find();
    const promiseMetricsMapping: { [alerting_group_id: string]: Promise<IMetric[]> | []; } = {};
    for (const alertGroup of alertGroups) {
      promiseMetricsMapping[alertGroup.alerting_group_id] = alertGroup.item_group_id
        ? ItemGroupWrapper.getMetrics(alertGroup.item_group_id, 'alerting')
        : alertGroup.custom_group_id
          ? CustomGroupWrapper.getMetrics(alertGroup.custom_group_id)
          : [];
    }

    const metricsMapping: { [alerting_group_id: string]: IMetric[]; } = await Promise.all(
      Object.entries(promiseMetricsMapping).map(async ([k, v]) => [k, await v])
    ).then(Object.fromEntries);

    const customGroups = await getDataSource().getRepository(CustomGroup).findBy({
      custom_group_id: In(alertGroups.map(alertGroup => alertGroup.custom_group_id))
    });

    return alertGroups.map(alertGroup => {
      const customGroup = customGroups.find(customGroup => customGroup.custom_group_id === alertGroup.custom_group_id);
      return {
        ...alertGroup,
        alerting_group_id: alertGroup.alerting_group_id,
        label: alertGroup.label,
        class: customGroup ? customGroup.class : alertGroup.class,
        hw_type: customGroup ? customGroup.hw_type : alertGroup.hw_type,
        subsystem: customGroup ? customGroup.subsystem : alertGroup.subsystem,
        excludeSubnets: alertGroup.excludeSubnets,
        custom_ips: alertGroup.custom_ips,
        alerts: alertGroup.alerts.map(alert => {
          return {
            alerting_group_id: alert.alerting_group_id,
            alerting_id: alert.alerting_id,
            triggered: alert.triggered,
            metric: alert.metric == "ping_status" ? { ...pingMetric, minInterval: (OneMinutePingClasses.includes(alertGroup.class) || OneMinutePingSubsystems.includes(alertGroup.subsystem)) ? 1 : 5 }
              : metricsMapping[alertGroup.alerting_group_id].find(metric => metric.metric === alert.metric)
                ? metricsMapping[alertGroup.alerting_group_id].find(metric => metric.metric === alert.metric)
                : {
                  metric: alert.metric,
                  label: alert.metric,
                  shortcut: null,
                  unit: null,
                  defaultPrefix: null,
                  defaultPrecision: 0
                },
            status: alert?.status,
            property_keys: alert?.property_keys,
            sensitivity: alert?.sensitivity,
            detectionMode: alert?.detectionMode,
            predictiveModel: alert?.predictiveModel,
            daysToThreshold: alert?.daysToThreshold,
            runAt: alert?.runAt,
            limit: Math.round(alert.limit * 1000) / 1000,
            peak: alert.peak,
            repeat: alert.repeat,
            exclude_start: alert.exclude_start,
            exclude_end: alert.exclude_end,
            ignore_start: alert.ignore_start,
            ignore_end: alert.ignore_end,
            mail_groups: alertGroups !== null
              ? this.transformMailGroups(alert.mail_groups, users, userId)
              : alert.mail_groups,
            level: alert.level,
            limitGreaterThan: alert.limitGreaterThan,
            integrations: !alert.integrations || Object.keys(alert.integrations).length === 0
              ? {
                snmp: false,
                servicenow: false,
                alerting_integrations: [],
                zabbix_integrations: []
              }
              : {
                ...alert.integrations,
                alerting_integrations: alert._alerting_integrations.map(integration => {
                  return {
                    label: integration._alerting_integration.label,
                    alerting_integration_id: integration.alerting_integration_id
                  };
                }),
                zabbix_integrations: alert._zabbix_integrations?.map(integration => {
                  return {
                    label: integration._zabbix_integration.label,
                    zabbix_integration_id: integration.zabbix_integration_id
                  };
                }) || []
              }
          } as GetFullAlert;
        }),
        ...ItemGroupWrapper.formatItemGroup<ItemGroupWithLabels>(alertGroup._item_group),
        custom_group_id: alertGroup.custom_group_id ? alertGroup.custom_group_id : null,
        custom_group_label: customGroup ? customGroup.label : null,
        disabled: alertGroup.disabled,
        group: alertGroup._group ? {
          group_id: alertGroup._group.group_id,
          name: alertGroup._group.name
        } : null
      };
    });
  }

  async getAlertingHistory(userId: number, groupIds: number[], from: Date, to: Date): Promise<AlertingHistoryWithCount[]> {

    const historyItems: AlertingHistoryWithCount[] = await this.alertingHistoryRepository.find({
      where: [{
        _alerting_group: {
          user_id: userId,
          group_id: IsNull()
        },
        triggeredAt: And(LessThan(to), MoreThan(from))
      }, {
        _alerting_group: {
          group_id: In(groupIds)
        },
        triggeredAt: And(LessThan(to), MoreThan(from))
      }]
    });

    const historyItemIds = historyItems.map(item => item.alerting_history_id);

    const historyItemsCounts: { [key: string]: { count: number; }; } = {};
    (await this.alertingHistoryItemRepository.createQueryBuilder('item')
      .select('item.alerting_history_id', 'alerting_history_id')
      .addSelect('COUNT(item.item_id)', 'count')
      .where('item.alerting_history_id = ANY(:ids)', { ids: historyItemIds })
      .groupBy('item.alerting_history_id')
      .getRawMany()).forEach(row => {
        historyItemsCounts[row.alerting_history_id] = { count: parseInt(row.count, 10) };
      });


    const alertingGroupIds = new Set(historyItems.map(item => item.alerting_group_id));

    const groupMap = new Map<string, AlertingGroup>();
    const groups = this.alertingGroupRepository.find({
      where: {
        alerting_group_id: In(Array.from(alertingGroupIds))
      }
    });

    for (const group of await groups) {
      groupMap.set(group.alerting_group_id, group);
    }


    for (const item of historyItems) {
      item._alerting_group = groupMap.get(item.alerting_group_id);
      item.count = historyItemsCounts[item.alerting_history_id]?.count || 0;
    }

    return historyItems;
  }

  async saveAlertingIntegration(alertingIntegration: SaveAlertingIntegration, userId: number): Promise<AlertingIntegration> {
    return this.alertingIntegrationRepository.save({
      ...alertingIntegration,
      user_id: userId,
      group_id: alertingIntegration.group_id ? alertingIntegration.group_id : null
    });
  }

  async getAllIntegrations(userId: number, groupIds: number[]): Promise<AlertingIntegration[]> {
    return this.alertingIntegrationRepository.find({
      relations: { _group: true } as any,
      where: [
        { user_id: userId, group_id: IsNull() },
        { group_id: In(groupIds) },
        { user_id: IsNull(), group_id: IsNull() } // legacy global integrations
      ]
    });
  }

  async getIntegrationById(integrationId: string): Promise<AlertingIntegration> {
    return await this.alertingIntegrationRepository.findOne({
      where: { alerting_integration_id: integrationId }
    });
  }

  async deleteIntegration(id: string, userId: number, groupIds: number[]): Promise<boolean> {
    const integration = await this.alertingIntegrationRepository.findOneBy([
      { alerting_integration_id: id, user_id: userId, group_id: IsNull() },
      { alerting_integration_id: id, group_id: In(groupIds) },
      { alerting_integration_id: id, user_id: IsNull(), group_id: IsNull() } // legacy
    ]);
    if (!integration) return false;
    const deleted = await this.alertingIntegrationRepository.delete({ alerting_integration_id: id });
    return deleted.affected === 1;
  }

  async updateIntegration(id: string, updateData: SaveAlertingIntegration, userId: number, groupIds: number[]): Promise<AlertingIntegration> {
    const integration = await this.alertingIntegrationRepository.findOneBy([
      { alerting_integration_id: id, user_id: userId, group_id: IsNull() },
      { alerting_integration_id: id, group_id: In(groupIds) },
      { alerting_integration_id: id, user_id: IsNull(), group_id: IsNull() } // legacy
    ]);
    if (!integration) {
      throw new XormonException("Integration not found", HttpStatus.NOT_FOUND);
    }

    Object.assign(integration, updateData, {
      group_id: updateData.group_id ? updateData.group_id : null,
      user_id: userId
    });
    return this.alertingIntegrationRepository.save(integration);
  }

  async testIntegration(integration: AlertingIntegration): Promise<AlertingIntegrationTest> {
    try {
      if (!integration.url) {
        throw new XormonException('Integration URL is missing', HttpStatus.BAD_REQUEST);
      }

      // dummy data for user defined placeholders
      const placeholdersByBody = {
        body: {
          '{SUBSYSTEM}': 'test-subsystem',
          '{TIME}': new Date().toISOString(),
          '{AUTHOR}': 'test-user',
          '{ALERT_NAME}': 'test-alert',
          '{METRIC}': 'test-metric',
          '{LIMIT}': '100',
          '{LEVEL}': 'warning',
          '{ITEMS}': 'test-item',
          '{ITEMS_WITH_VALUES}': 'test-item:50',
          '{ITEMS_WITH_PARENTS}': 'test-item:parent',
          '{ITEMS_WITH_TAGS}': 'test-item:[test_tag1,test_tag2]',
          '{ITEM_IDS}': 'test-id',
          '{VALUES}': '50',
          '{PARENTS}': 'test-parent'
        },
        body2: {
          '{STATUS}': 'critical',
          '{TIME}': new Date().toISOString(),
          '{DEVICE}': 'test-device',
          '{REASON}': 'test-reason',
          '{HW_TYPE}': 'test-hw-type',
          '{CLASS}': 'test-class',
        },
        body3: {
          '{STATUS}': 'offline',
          '{TIME}': new Date().toISOString(),
          '{REASON}': 'test-reason',
          '{SYSTEM}': 'test-system',
          '{REMOTE_SYSTEM}': 'test-remote-system',
          '{SOURCE_VOL}': 'test-source-vol',
          '{TARGET_VOL}': 'test-target-vol',
          '{HW_TYPE}': 'test-hw-type',
          '{CLASS}': 'test-class'
        },
        body4: {
          '{STATUS}': 'warning',
          '{TIME}': new Date().toISOString(),
          '{SNAPSHOT_NAME}': 'test-name',
          '{SYSTEM}': 'test-system',
          '{SOURCE_VOL}': 'test-source-vol',
          '{TARGET_VOL}': 'test-target-vol',
          '{HW_TYPE}': 'test-hw-type',
          '{CLASS}': 'test-class',
          '{START_TIME}': new Date().toISOString(),
          '{PROGRESS}': '50%'
        }
      };

      // check alerts, hw events and mirrors body and sent test for each body filled
      const bodies = ['body', 'body2', 'body3', 'body4'] as const;
      let hasAnyBody = false;
      for (const bodyKey of bodies) {
        const bodyContent = integration[bodyKey];

        if (bodyContent && Object.keys(bodyContent).length > 0) {
          hasAnyBody = true;
          try {
            const testBody = {
              test_message: `This is a test message from OpenStorMon`,
              ...bodyContent
            };

            let bodyStr = JSON.stringify(testBody);
            const placeholders = placeholdersByBody[bodyKey];

            for (const [placeholder, value] of Object.entries(placeholders)) {
              bodyStr = bodyStr.replaceAll(placeholder, value);
            }

            const response = await RequestBuilder.simpleRequest({
              url: integration.url,
              method: integration.method as RequestMethod || RequestMethod.POST,
              protocol: integration.url.startsWith('https') ? PROTO.HTTPS : PROTO.HTTP,
              headers: {
                ...(integration.headers || {})
              }, body: bodyStr
            });
            if (response.statusCode >= 400) {
              console.error(`Body ${bodyKey} failed for integration ${integration.label}:`, response.body);
              return {
                success: "error",
                message: response.body || `Failed to send test request. Status code: ${response.statusCode}`,
                error: response.body
              };
            }
          } catch (requestError) {
            console.error(`Body ${bodyKey} failed for integration ${integration.label}:`, requestError);
            if (requestError.code === 'ENOTFOUND' || requestError?.error?.code === 'ENOTFOUND') {
              return {
                success: "error",
                message: `Could not resolve host: ${integration.url}`,
                error: requestError.message ? requestError.message : requestError?.error ? requestError.error : 'Could not resolve host'
              };
            }
            if (requestError.code === 'ECONNREFUSED' || requestError?.error?.code === 'ECONNREFUSED') {
              return {
                success: "error",
                message: `Connection refused at ${integration.url}`,
                error: requestError.message ? requestError.message : requestError?.error ? requestError.error : 'Connection refused'
              };
            }
            return {
              success: "error",
              message: `Failed to send test request for body ${bodyKey}. Error: ${requestError.message}`,
              error: requestError.message
            };
          }
        }
      }
      if (!hasAnyBody) {
        return {
          success: "warning",
          message: 'No body content to test. Please define at least one JSON body with content.',
          error: 'No body content to test'
        };
      }
    } catch (error) {
      throw error instanceof XormonException ? error : new XormonException(error.message || 'Failed to test integration', HttpStatus.INTERNAL_SERVER_ERROR);
    }
    return {
      success: "ok",
      message: 'Test request sent successfully',
      error: null
    };
  }

  async testHwEvent(hwEventId: string) {

    const hwEvent = await this.hwEventDeviceGroupRepository.findOne({
      where: { device_group_id: hwEventId },
      relations: {
        _alerting_integrations: {
          _alerting_integration: true
        },
        _zabbix_integrations: {
          _zabbix_integration: true
        },
        mail_groups: true,
        _item_group: {
          items: true
        },
        _hw_type: true
      }
    });

    const allHsIds = (await this.healthStatusRepository
      .createQueryBuilder("health_status")
      .select("DISTINCT health_status.item_id")
      .execute()).map(hs => hs.item_id);

    let settings = await Settings.get({
      keys: ['ALERTING_XORMON_URL', 'SERVICENOW_INSTANCE', 'SERVICENOW_USER', 'SERVICENOW_PASS', 'SERVICENOW_TYPE', 'SERVICENOW_CLASS', 'SERVICENOW_CUSTOM', 'GLOB_SNMP_TRAP_HOST', 'GLOB_SNMP_COMMUNITY', "GLOB_EVENT_INTERVAL"]
    });

    const mails = [];

    if (hwEvent.mail_groups?.length) {
      for (const mailGroup of hwEvent.mail_groups) {
        for (const mail of mailGroup.mails) {
          mails.push(mail);
        }
      }
    }

    const statusSubsystems = findStatusSubsystemsPerHwtype(
      hwEvent.class !== "all" ? hwEvent.class : undefined,
      hwEvent.hw_type !== "all" ? hwEvent.hw_type : undefined,
    );
    const hwAlertSubsystems = new Set<string>();
    const subsystemsByHwType: { [hw_type: string]: Set<string>; } = {};
    for (const hw_type in statusSubsystems) {
      subsystemsByHwType[hw_type] = new Set<string>();
      for (const subsys of statusSubsystems[hw_type]) {
        if (subsys !== "port") {
          hwAlertSubsystems.add(subsys);
          subsystemsByHwType[hw_type].add(subsys);
        }
      }
    }

    const itemsToAlert = await this.objectItemsRepository.find({
      where: {
        subsystem: hwEvent.subsystem && hwEvent.subsystem !== "all" ? hwEvent.subsystem : In([...hwAlertSubsystems.values()]),
        hw_type_entity: {
          class: hwEvent.class === "all" ? null : hwEvent.class,
        },
        hw_type: hwEvent.hw_type === "all" ? Not(In([HwTypeKey.LINUX])) : hwEvent.hw_type,
        item_id: hwEvent?._item_group?.items?.length ? In(hwEvent._item_group.items.map(item => item.item_id)) : In(allHsIds)
      },
      relations: {
        hw_type_entity: true,
      }
    });

    // The where above matches against the flat union of all subsystems (hwAlertSubsystems),
    // so an item can match a subsystem that belongs to a different hw_type. Filter per hw_type here.
    const subsystemFilteredItems = hwEvent.subsystem && hwEvent.subsystem !== "all"
      ? itemsToAlert
      : itemsToAlert.filter(item => subsystemsByHwType[item.hw_type]?.has(item.subsystem));

    const filteredItems = hwEvent?._item_group?.regex ? subsystemFilteredItems.filter(item => new RegExp(hwEvent._item_group.regex[0]).test(item.label)) : subsystemFilteredItems;

    for (const item of filteredItems) {
      const hs: HealthStatus = {
        status: Status.TEST,
        item_id: item.item_id,
        data: 'Test alert for HW Event',
        type: StatusType.HEALTH,
        createdAt: new Date(),
        updatedAt: new Date()
      };
      const link = URL.createHsLink(item.hw_type_entity.class, item.hw_type, item.label, item.item_id, settings);
      const header = `OpenStorMon HW Alert [TEST] ${item.label} [HW Event TEST Alert]`;
      const message = `
      <b>OpenStorMon Alert</b><br>
      HW Event test for device ${item.label}<br>
      ${link ? "Test link: <a href='" + link + "'>" + link + "</a>" : ""}
      `;

      if (mails.length) {
        console.log(`Sending test email for HW Event ${hwEvent.label} to:`, mails.length, 'recipients');
        this.mailService.send(mails, header, message);
      }

      if (hwEvent._alerting_integrations?.length) {
        console.log(`Sending test alert for HW Event ${hwEvent.label} to:`, hwEvent._alerting_integrations.length, 'custom integrations');
        for (const integration of hwEvent._alerting_integrations) {
          const alertingIntegration = integration._alerting_integration;
          if (alertingIntegration) {
            try {
              console.log(`Testing integration ${alertingIntegration.label} for HW Event ${hwEvent.label}`);
              await IntegrationSender.sendCustomIntegration(integration, hs, item as any);
            } catch (error) {
              console.error(`Failed to test integration ${alertingIntegration.label}: ${error.message}`);
            }
          }
        }
      }

      if (hwEvent._zabbix_integrations?.length) {
        console.log(`Sending test alert for HW Event ${hwEvent.label} to:`, hwEvent._zabbix_integrations.length, 'Zabbix integrations');
        for (const integration of hwEvent._zabbix_integrations) {
          if (integration._zabbix_integration) {
            try {
              console.log(`Testing Zabbix integration ${integration._zabbix_integration.label} for HW Event ${hwEvent.label}`);
              await IntegrationSender.sendZabbixIntegration(integration, hs, item as any);
            } catch (error) {
              console.error(`Failed to test Zabbix integration ${integration._zabbix_integration.label}: ${error.message}`);
            }
          }
        }
      }

      if (hwEvent.integrations?.snmp) {
        const snmpTrapHost = settings['GLOB_SNMP_TRAP_HOST'];
        const snmpCommunity = settings['GLOB_SNMP_COMMUNITY'];
        if (!snmpTrapHost || !snmpCommunity) {
          console.error('SNMP integration is not configured properly');
        } else {
          this.snmpHandler.send(settings, header, message, item as any, hs);
        }

      }
      if (hwEvent.integrations?.servicenow) {
        const servicenowInstance = settings['SERVICENOW_INSTANCE'];
        const servicenowUser = settings['SERVICENOW_USER'];
        const servicenowPass = settings['SERVICENOW_PASS'];

        if (!servicenowInstance || !servicenowUser || !servicenowPass) {
          console.error('ServiceNow integration is not configured properly');
        } else {
          this.servicenowHandler.send(settings, header, message, item as any, hs);
        }


      }
    }


  }

  // async testIntegration(integration: AlertingIntegration): Promise<void> {
  //   try {
  //     if (!integration.url) {
  //       throw new XormonException('Integration URL is missing', HttpStatus.BAD_REQUEST);
  //     }

  //     // dummy data for user defined placeholders
  //     const placeholdersByBody = {
  //       body: {
  //         '{SUBSYSTEM}': 'test-subsystem',
  //         '{TIME}': new Date().toISOString(),
  //         '{AUTHOR}': 'test-user',
  //         '{ALERT_NAME}': 'test-alert',
  //         '{METRIC}': 'test-metric',
  //         '{LIMIT}': '100',
  //         '{LEVEL}': 'warning',
  //         '{ITEMS}': 'test-item',
  //         '{ITEMS_WITH_VALUES}': 'test-item:50',
  //         '{ITEMS_WITH_PARENTS}': 'test-item:parent',
  //         '{ITEM_IDS}': 'test-id',
  //         '{VALUES}': '50',
  //         '{PARENTS}': 'test-parent'
  //       },
  //       body2: {
  //         '{STATUS}': 'critical',
  //         '{DEVICE}': 'test-device',
  //         '{REASON}': 'test-reason',
  //         '{HW_TYPE}': 'test-hw-type',
  //         '{CLASS}': 'test-class'
  //       },
  //       body3: {
  //         '{STATUS}': 'offline',
  //         '{REASON}': 'test-reason',
  //         '{SYSTEM}': 'test-system',
  //         '{REMOTE_SYSTEM}': 'test-remote-system',
  //         '{SOURCE_VOL}': 'test-source-vol',
  //         '{TARGET_VOL}': 'test-target-vol',
  //         '{HW_TYPE}': 'test-hw-type',
  //         '{CLASS}': 'test-class'
  //       }
  //     };

  //     // check alerts, hw events and mirrors body and sent test for each body filled
  //     const bodies = ['body', 'body2', 'body3'] as const;

  //     for (const bodyKey of bodies) {
  //       const bodyContent = integration[bodyKey];

  //       if (bodyContent && Object.keys(bodyContent).length > 0) {
  //         const testBody = {
  //           test_message: `This is a test message from OpenStorMon`, // add test message up in body
  //           ...bodyContent
  //         };

  //         let bodyStr = JSON.stringify(testBody);
  //         const placeholders = placeholdersByBody[bodyKey];

  //         for (const [placeholder, value] of Object.entries(placeholders)) {
  //           bodyStr = bodyStr.replaceAll(placeholder, value);
  //         }

  //         const response = await RequestBuilder.simpleRequest({
  //           url: integration.url,
  //           method: integration.method as RequestMethod || RequestMethod.POST,
  //           protocol: integration.url.startsWith('https') ? PROTO.HTTPS : PROTO.HTTP,
  //           headers: {
  //             ...(integration.headers || {})
  //           },
  //           body: bodyStr
  //         });

  //         if (response.statusCode >= 400) {
  //           throw new XormonException(
  //             `Integration test failed for ${bodyKey} with status ${response.statusCode}`,
  //             HttpStatus.BAD_REQUEST
  //           );
  //         }
  //       }
  //     }
  //   } catch (error) {
  //     throw new XormonException(
  //       `Integration test failed: ${error.message}`,
  //       error.status || HttpStatus.BAD_REQUEST
  //     );
  //   }
  // }

  async getHwEventHistoryTriggers(from: Date, to: Date): Promise<HealthStatusHistory[]> {

    const historyTriggers = await this.healthStatusHistoryRepository.find({
      relations: {
        _item: {
          hw_type_entity: true,
        },

      },
      where: {
        createdAt: Between(from, to),
        silent: false
      }
    });

    const hostcfg_ids = [];

    for (const history of historyTriggers) {
      if (!history._item) {
        hostcfg_ids.push(history.item_id);
      }
    }

    const hostcfgs = await this.hostcfgRepository.find({
      relations: {
        hw_type_entity: true,
      },
      where: {
        hostcfg_id: In(hostcfg_ids)
      }
    });
    const items = await this.objectItemsRepository.find({
      relations: {
        hw_type_entity: true,
      },
      where: {
        item_id: In(hostcfg_ids)
      },
      withDeleted: true
    });
    const hostcfg_id_map = {};
    const object_id_map = {};
    for (const item of items) {
      object_id_map[item.item_id] = item;
    }
    for (const hostcfg of hostcfgs) {
      hostcfg_id_map[hostcfg.hostcfg_id] = hostcfg;
    }

    for (const history of historyTriggers) {
      if (!history._item) {
        if (hostcfg_id_map[history.item_id]) {
          history._item = hostcfg_id_map[history.item_id];
        } else if (object_id_map[history.item_id]) {
          history._item = object_id_map[history.item_id];
        }
      }
    }


    return historyTriggers.filter(history => {
      return history._item && history._item.hw_type_entity;
    }).sort((a, b) => {
      if (a.createdAt.getTime() > b.createdAt.getTime()) {
        return -1;
      } else if (a.createdAt.getTime() < b.createdAt.getTime()) {
        return 1;
      }
      return 0;
    });
  }

  mappingHwEventHistoryTriggers(histories: HealthStatusHistory[], user: User): HwEventsHistory[] {
    const url = new URL();
    return histories.map(history => {
      const startTriggers = history.startTriggers ? history.startTriggers.map(trigger => ({ label: trigger })) : [];
      const endTriggers = history.endTriggers ? history.endTriggers.map(trigger => ({ label: trigger })) : [];
      const _url = history._item?.subsystem ? url.generateFromObject(history._item, 'health-status', undefined, user, null, history._item.subsystem === "device" ? 'health-status' : undefined) : history._item ? URL.generate(history._item.hw_type, "health-status") : undefined;
      return {
        health_status_history_id: history.health_status_history_id,
        item_id: history.item_id,
        type: history.type,
        label: history._item ? history._item.label : null,
        status: history.status,
        reason: history.reason,
        createdAt: history.createdAt,
        endedAt: history.endedAt,
        duration: history.endedAt && history.createdAt ? Math.round((history.endedAt.getTime() - history.createdAt.getTime()) / (1000 * 60 * 60)) : 0,
        startTriggers: startTriggers,
        endTriggers: endTriggers,
        hw_type_label: history?._item?.hw_type_entity.label,
        hw_type: history?._item?.hw_type_entity.hw_type,
        url: _url,
      } as HwEventsHistory;
    });

  }

  async anomaliesCheck(anomalyCheckBody: AnomalyCheckBody) {
    console.log(anomalyCheckBody);
    let body = [];
    const objectItems = anomalyCheckBody.custom_group_id ? await CustomGroupWrapper.getItems(anomalyCheckBody.custom_group_id, true)
      : await ItemGroupWrapper.getItemsByData(anomalyCheckBody.group, anomalyCheckBody.subsystem, anomalyCheckBody.hwType, anomalyCheckBody.className, { hw_type: true, subsystem: true });

    const agentMapping = await getDataSource().getRepository(AgentMapping).find({
      where: {
        item_id: In(objectItems.map(i => i.item_id)),
      },
      relations: {
        _agent: true
      }
    });


    for (const currentOI of objectItems) {
      const mappedAgent = agentMapping.find(am => am.item_id == currentOI.item_id);
      const subsystem = mappedAgent && mappedAgent._agent ? mappedAgent._agent.subsystem : currentOI.subsystem;
      const hw_type = mappedAgent && mappedAgent._agent ? mappedAgent._agent.hw_type : currentOI.hw_type;
      const item_id = mappedAgent && mappedAgent._agent ? mappedAgent._agent.item_id : currentOI.item_id;

      body.push({
        "detection_mode": anomalyCheckBody.detectionMode,
        "last_alert": new Date(),
        "sensitivity": anomalyCheckBody.sensitivity,
        "repeat": anomalyCheckBody.repeat,
        "id": item_id,
        "frequency": "5m",
        "schema": "metrics",
        "table": `metrics_${hw_type}_${subsystem}_5m`,
        "metric": anomalyCheckBody.metric,
        "label": currentOI.label,
      });
    }

    try {

      const url = `${AlertHandler.getAnalyzerURL()}/analyzer/detection/generate`;
      const response: RequestResponse = await RequestBuilder.simpleRequest({
        url,
        method: RequestMethod["POST"],
        protocol: url.startsWith('https') ? PROTO.HTTPS : PROTO.HTTP,
        body: JSON.stringify(body),
        headers: { "content-type": "application/json" },
        timeout: 20 * 60 * 60 * 1000
      });
      //console.log(response);
      //console.log(JSON.stringify(response.body, undefined,2));
      //if (response.statusCode && response.statusCode >= 200 && response.statusCode < 300) {
      //    //this.winstonLogger.info(`Request to ${url} succeeded with status code: ${response.statusCode}`);
      //} else {
      //    //this.winstonLogger.warn(`Request to ${url} returned status code: ${response.statusCode}`);
      //}
      ////this.winstonLogger.info(`Full response: ${JSON.stringify(JSON.parse(response.body), null, 2)}`);
      //     //return response;
      return response.body;
    } catch (e) { }

  }

  async getPingStatus() {
    this.pingService.getPingStatus();
  }

  async getAlertingHistoryItems(alertingHistoryId: string): Promise<AlertingHistoryItem[]> {
    return this.alertingHistoryItemRepository.find({
      where: { alerting_history_id: alertingHistoryId },
      relations: {
        _item: {
          hw_type_entity: true,
          parents: {
            _parent: true
          }
        }
      }
    });
  }

  async getAlertingHistoryItemsByIds(ids: string[]): Promise<AlertingHistoryItem[]> {
    if (ids.length === 0) {
      return [];
    }
    return this.alertingHistoryItemRepository.find({
      where: { alerting_history_id: In(ids) },
      relations: {
        _item: {
          hw_type_entity: true,
        },
      },
    });
  }

  async mapAgentAlertingHistoryItemsUrls(items: Item[]): Promise<Item[]> {
    if (items.length) {
      const agents = await this.agentMappingRepository.find(
        {
          where: {
            agent_id: In(items.map(i => i.item_id).filter(id => id !== null))
          },
          relations: {
            _item: true
          }
        });
      const agentMap: { [key: string]: ObjectItem; } = {};
      for (const agent of agents) {
        agentMap[agent.agent_id] = agent._item;
      }
      for (const item of items) {
        if (agentMap[item.item_id]) {
          item.url = URL.generate(agentMap[item.item_id].hw_type, agentMap[item.item_id].subsystem, agentMap[item.item_id].item_id);
        }
      }
    }
    return items;
  }

  async getAlertingActivity(user_id: number, groups: number[] = []): Promise<AlertActivity[]> {
    const activity: AlertActivity[] = [];
    const ags = (await this.getAlertingGroups(user_id, groups, undefined)).filter(ag => ag.disabled === false);
    for (const ag of ags) {
      let activeAg: AlertGroupWithActiveItems;
      try {
        activeAg = await this.getAlertingGroupWithActiveItems(ag.alerting_group_id, user_id, groups);
      } catch (e) {
        continue;
      }
      const itemIds = activeAg.alerts.flatMap(alert => alert.items.map(item => item.item_id));

      const itemsWithParents: Item[] = addRootParent(
        ObjectItemToArchItem(await this.objectItemsRepository.find({
          where: {
            item_id: In(itemIds)
          },
          relations: {
            hw_type_entity: true,
            parents: {
              _parent: true,
            }
          }
        })));

      const metricDefinitions = [...await ItemClass.getMetrics(itemIds), pingMetric];

      for (const alert of activeAg.alerts) {
        if (alert.activeItemsCount > 0) {
          alert.items.map(item => {
            const foundItem = itemsWithParents.find(i => i.item_id === item.item_id);
            if (item.isActive) {
              activity.push({
                alerting_group_id: activeAg.alerting_group_id,
                alerting_group_label: activeAg.label,
                alerting_group_alert_type: activeAg.alertType,
                triggered: item.triggered,
                level: alert.level,
                trigger_value: item.value,
                item_label: item.label,
                item_id: item.item_id,
                item_url: URL.generate(foundItem?.hw_type, foundItem?.subsystem, foundItem?.item_id),
                hw_type: ag.hw_type,
                hw_type_label: foundItem?._hw_type?.label,
                parent_label: foundItem?.root_parent?.label,
                parent_id: foundItem?.root_parent?.item_id,
                parent_url: URL.generate(foundItem?.root_parent?.hw_type, foundItem?.root_parent?.subsystem, foundItem?.root_parent?.item_id),
                metric: metricDefinitions.find(m => m.metric === item.metric) ?? { metric: item.metric, label: item.metric } as IMetric,
              });
            }
          });
        }
      }
    }

    return activity;
  }

  // zabbix
  async getZabbixIntegrations(userId: number, groupIds: number[]): Promise<ZabbixIntegrationDTO[]> {
    return await this.zabbixIntegrationRepository.find({
      relations: { _group: true },
      where: [
        { user_id: userId, group_id: IsNull() },
        { group_id: In(groupIds) },
        { user_id: IsNull(), group_id: IsNull() } // legacy global integrations
      ],
      order: { label: 'ASC' }
    });
  }

  async getZabbixIntegration(id: string): Promise<ZabbixIntegration> {
    const integration = await this.zabbixIntegrationRepository.findOne({
      where: { zabbix_integration_id: id },
    });

    if (!integration) {
      throw new XormonException("Zabbix integration not found", HttpStatus.NOT_FOUND);
    }

    return integration;
  }

  async saveZabbixIntegration(zabbixIntegration: SaveZabbixIntegration, userId: number): Promise<ZabbixIntegration> {
    return this.zabbixIntegrationRepository.save({
      ...zabbixIntegration,
      user_id: userId,
      group_id: zabbixIntegration.group_id ? zabbixIntegration.group_id : null
    });
  }

  async deleteZabbixIntegration(id: string, userId: number, groupIds: number[]): Promise<boolean> {
    const integration = await this.zabbixIntegrationRepository.findOneBy([
      { zabbix_integration_id: id, user_id: userId, group_id: IsNull() },
      { zabbix_integration_id: id, group_id: In(groupIds) },
      { zabbix_integration_id: id, user_id: IsNull(), group_id: IsNull() } // legacy
    ]);
    if (!integration) return false;
    const deleted = await this.zabbixIntegrationRepository.delete({ zabbix_integration_id: id });
    return deleted.affected === 1;
  }

  async updateZabbixIntegration(id: string, updateData: SaveZabbixIntegration, userId: number, groupIds: number[]): Promise<ZabbixIntegration> {
    const integration = await this.zabbixIntegrationRepository.findOneBy([
      { zabbix_integration_id: id, user_id: userId, group_id: IsNull() },
      { zabbix_integration_id: id, group_id: In(groupIds) },
      { zabbix_integration_id: id, user_id: IsNull(), group_id: IsNull() } // legacy
    ]);
    if (!integration) {
      throw new XormonException("Zabbix integration not found", HttpStatus.NOT_FOUND);
    }
    Object.assign(integration, updateData, {
      group_id: updateData.group_id ? updateData.group_id : null,
      user_id: userId
    });
    return this.zabbixIntegrationRepository.save(integration);
  }

}
