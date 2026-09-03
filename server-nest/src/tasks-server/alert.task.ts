import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { AlertingHwEmail } from '@xormon/entity/alertingHwEmail.entity';
import { HealthStatus, Status } from '@xormon/entity/healthStatus.entity';
import { HealthStatusHistory } from '@xormon/entity/healthStatusHistory.entity';
import { HostcfgStatus } from '@xormon/entity/hostcfgStatus.entity';
import { MailService } from '@xormon/mail/mail.service';
import { App } from '@xormon/service/configuration/App';
import { Settings } from '@xormon/service/configuration/Settings';
import { LoggerFactory } from '@xormon/service/log/WinstonLogger';
import { HealthStatus as HealthStatusMenu } from '@xormon/service/menu/menu/HealthStatus';
import { AlertHandler } from '@xormon/service/alerting/alert.handler';
import { PingService } from '@xormon/service/alerting/ping.service';
import { In, IsNull, Not, Repository } from 'typeorm';
import * as winston from 'winston';
import { URL } from '@xormon/service/menu/menu/URL';
import { AlertingHistory } from '@xormon/entity/alertingHistory.entity';
import { ProxySync } from '@xormon/entity/proxySync.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { MailGroup } from '@xormon/common/mailGroup.dto';
import { TaskMonitor } from './TaskMonitor';

@Injectable()
export class AlertTask implements OnApplicationShutdown {
  private logger = new Logger(AlertTask.name);

  private winstonLogger: winston.Logger;

  constructor(
    @InjectRepository(AlertingHwEmail) private alertingHwEmailsRepository: Repository<AlertingHwEmail>,
    @InjectRepository(HostcfgStatus) private hostcfgstatusRepository: Repository<HostcfgStatus>,
    @InjectRepository(HealthStatusHistory) private healthStatusHistoryRepository: Repository<HealthStatusHistory>,
    @InjectRepository(HealthStatus) private healthStatusRepository: Repository<HealthStatus>,
    @InjectRepository(AlertingHistory) private alertingHistoryRepository: Repository<AlertingHistory>,
    @InjectRepository(ProxySync) private proxySyncRepository: Repository<ProxySync>,
    @InjectRepository(ObjectItem) private objectItemRepository: Repository<ObjectItem>,
    @InjectRepository(MailGroup) private mailGroupRepository: Repository<MailGroup>,
    private mailService: MailService,
    private alertHandler: AlertHandler,
    private pingService: PingService,
  ) {
    this.winstonLogger = LoggerFactory('alerting');
  }

  onApplicationShutdown(signal?: string) {
    this.winstonLogger.close();
  }

  //@Cron(CronExpression.EVERY_MINUTE)
  //@Cron(CronExpression.EVERY_5_MINUTES)
  async checkAlerts() {

    if (!App.isProduction() && !(await App.isMaster())) {
      return;
    }
    await this.mailService.handleTransportStatus();

    return this.alertHandler.checkAlerts(new Date());
  }

  //@Cron(CronExpression.EVERY_30_MINUTES)
  //@Cron(CronExpression.EVERY_MINUTE)
  async checkHwAlerts() {

    if (!(await App.isMaster())) {
      return;
    }

    await this.mailService.handleTransportStatus();

    // alerting OpenStorMon UI URL
    let settings = await Settings.get({
      keys: ['ALERTING_XORMON_URL']
    });

    if (settings['ALERTING_XORMON_URL'] && settings['ALERTING_XORMON_URL'][settings['ALERTING_XORMON_URL'].length - 1] !== '/') {
      settings['ALERTING_XORMON_URL'] = settings['ALERTING_XORMON_URL'] + '/';
    }

    // quere init
    const queue: Promise<void>[] = [];

    // for testing, last 30 minutes
    const LAST_CHECK = new Date(Date.now() - 30 * 60 * 1000);

    // get email
    const mailGroups = await this.alertingHwEmailsRepository.find({
      relations: {
        _mail_group: true
      }
    });
    let mails = [];
    mailGroups.forEach(mailGroup => {
      mails = mails.concat(mailGroup._mail_group.mails);
    })

    const checkedItems = await this.hostcfgstatusRepository.find({
      relations: {
        _hostcfg: {
          hw_type_entity: true,
          relations: {
            _item: {
              parents: true
            }
          }
        }
      },
      where: {
        perfTriggered: false,
        _hostcfg: {
          disabled: false,
          relations: {
            _item: [
              {
                parents: {
                  parent: IsNull()
                },
                hw_type: Not(In(['timescaledb', 'linux'])),
                subsystem: In(['device', 'server', 'cluster', 'db', 'vcenter', 'host'])
              },
              {
                hw_type: "sanbrcd",
              }
            ]
          }
        }
      }
    });

    for (const hostcfgStatus of checkedItems) {
      if (!hostcfgStatus.data && hostcfgStatus.lastData && new Date().getTime() - hostcfgStatus.lastData.getTime() >= HealthStatusMenu.LAST_DATA_UPDATE_LIMIT) {
        // send email
        const link = URL.createHsLink(hostcfgStatus._hostcfg.hw_type_entity.class, hostcfgStatus._hostcfg.hw_type, hostcfgStatus._hostcfg.label, hostcfgStatus._hostcfg.relations[0].item_id, settings);
        queue.push(this.mailService.send(mails, `OpenStorMon Performance Alert [error] ${hostcfgStatus._hostcfg.relations[0]._item.label}`, `
            <b>OpenStorMon Alert</b><br>
            Device doesn't provide performance statistics for longer than 3 hour.<br>
            Check connection to the device under Settings -> Monitoring -> Device
            ${link ? "Check it out in the OpenStorMon UI: <a href='" + link + "'>" + link + "</a>" : ""}
            `));

        this.winstonLogger.info(`OpenStorMon Performance Alert, Alert level:${Status.ERROR}, Item: ${hostcfgStatus._hostcfg.relations[0]._item.label}, Reason: Device doesn't provide performance statistics for longer than 1 hour`);
        hostcfgStatus.perfTriggered = true;
        delete hostcfgStatus._hostcfg;
        await this.hostcfgstatusRepository.save(hostcfgStatus);
      }
    }
    await Promise.all(queue);
  }

  //@Cron(CronExpression.EVERY_30_MINUTES)
  async closeDifferingHealthStatusHistory() {
    const runningHsHistory = await this.healthStatusHistoryRepository.findBy({ endedAt: IsNull() });
    const itemIds = runningHsHistory.map((v) => v.item_id);
    const currentHs = await this.healthStatusRepository.find({
      where: {
        item_id: In(itemIds)
      }
    });

    const sanPortItems = await this.objectItemRepository.find({
      select: { item_id: true },
      where: { item_id: In(itemIds), subsystem: 'sanport' }
    });
    const sanPortItemIds = new Set(sanPortItems.map((i) => i.item_id));

    let hsHistoryToEnd: HealthStatusHistory[] = [];

    const hsStatusMap: { [key: string]: HealthStatus } = {};

    for (const hs of currentHs) {
      hsStatusMap[hs.item_id + hs.type] = hs;
    }

    for (const history of runningHsHistory) {
      if (sanPortItemIds.has(history.item_id)) {
        continue;
      }
      const id = history.item_id + history.type;
      if (hsStatusMap[id] && hsStatusMap[id].status !== history.status) {
        history.endedAt = new Date();
        hsHistoryToEnd.push(history);
      }
    }

    await this.healthStatusHistoryRepository.save(hsHistoryToEnd);
  }


  async checkProxySync() {

    const proxySyncs = await this.proxySyncRepository.find();
    const now = new Date();
    const limit = 60 * 60 * 1000; //60 minutes
    const syncToAlert: ProxySync[] = [];
    for (const proxySync of proxySyncs) {
      if (proxySync.alerted) {
        continue;
      }

      const updated = new Date(proxySync.updated_at.getTime());
      if (now.getTime() - updated.getTime() >= limit) {
        this.winstonLogger.info(`ProxySync Alert, Alert level:${Status.ERROR}, ProxySync: ${proxySync.ip_host}, Reason: ProxySync hasn't been updated for more than 1 hour`);

        proxySync.alerted = true;
        await this.proxySyncRepository.save(proxySync);
        syncToAlert.push(proxySync);
      }
    }

    if (syncToAlert.length > 0) {
      const { PROXY_ALERTING_MAILS } = await Settings.get({ keys: ["PROXY_ALERTING_MAILS"] });
      if (PROXY_ALERTING_MAILS) {
        const mail_ids = PROXY_ALERTING_MAILS.split(',').map(val => Number(val));
        const mailGroups = await this.mailGroupRepository.find({ where: { mail_group_id: In(mail_ids) } });
        const mails = mailGroups.map((mailGroup) => mailGroup.mails).flat();
        if (!this.mailService.isTransportSetUp()) {
          await this.mailService.refreshTransport();
        }
        for (const alert of syncToAlert) {
          await this.mailService.send(mails, `ProxySync Alert [error]`, `
          <b>OpenStorMon Alert</b><br>
          ProxySync hasn't been updated for more than 1 hour<br>
          Host IP: <${alert.ip_host}><br>
          Last Connection: ${alert.updated_at}
          `);
        }
      }
    }
  }

  async collectPingStatus() {
    const taskMonitor = new TaskMonitor('collectPingStatus', 'Ping Status');
    taskMonitor.start();

    try {
      this.pingService.getPingStatus();
    } catch (e) {
      taskMonitor.log("[PingStatus Error]: " + e);
    }
    taskMonitor.end();
  }
}

// @Cron(CronExpression.EVERY_MINUTE)
// async checkHealthStatus() {
//   const statuses = await this.healthStatusRepository.find();
//   const now = new Date();
//   const limit = 30; // minutes
//   for (const status of statuses) {
//     if (status.status === Status.UNKNOWN) {
//       continue;
//     }
//     const updated = new Date(status.updated);
//     if (now.getTime() - updated.getTime() >= 60 * limit * 1000) {
//       this.logger.warn('[Health Status] Status of ' + status.item_id + ' has not been updated for more than ' + limit + ' minutes');

//       // this.eventEmitter.emit('message.created', {
//       //   event: 'message',
//       //   message: {
//       //     url: 'localhost:3000',
//       //     header: 'Health Status',
//       //     text: 'Status of ' + status.item_id + ' has not been updated for more than ' + limit + ' minutes',
//       //     level: Level.warning,
//       //     timestamp: Date.now(),
//       //   },
//       // });

//       // save unknown state
//       status.status = Status.UNKNOWN;
//       this.healthStatusRepository.save(status);
//     }
//   }
// }

// static async checkLastHealthStatus(newHealthStatuses: HealthStatus[]): Promise<boolean> {
//   const logger = new Logger(AlertTask.name);
//   const repository = getDataSource().getRepository(HealthStatus);
//   const lastHealthStatuses = await repository.find();
//   const statusPriority: StatusPriority = new StatusPriority();

//   let healthCheck = [];
//   for (const lastHealthStatus of lastHealthStatuses) {
//     healthCheck[lastHealthStatus.item_id] = lastHealthStatus.status;
//   }

//   for (const newHealthStatus of newHealthStatuses) {
//     if (statusPriority.priority[newHealthStatus.status] > statusPriority.priority[healthCheck[newHealthStatus.item_id]]) {
//       logger.warn(
//         '[Health Status] Status of ' +
//           newHealthStatus.item_id +
//           ' has changed from ' +
//           healthCheck[newHealthStatus.item_id] +
//           ' to ' +
//           newHealthStatus.status
//       );
//     }
//   }

//   return true;
// }
