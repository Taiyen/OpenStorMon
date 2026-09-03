import { Injectable, Logger } from '@nestjs/common';
import { LOG_TYPE } from '@xormon/common/constants/log.constants';
import { AgentLogRow, AgentLogsRequest, AixLogRow, LogItem } from '@xormon/common/log.dto';
import { App } from '../configuration/App';
import { Microservice } from '@xormon/entity/microservice.entity';
import { Any, Between, In, Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { PM2 } from '../configuration/PM2';
import { Log } from '@xormon/entity/log.entity';
import { ACLCheck } from '../acl/ACLCheck';
import { User } from '../users/User';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { URL } from '../menu/menu/URL';
import { Request } from 'express';
import { addRootParent, ObjectItemToArchItem } from '../metrics/Definitions';
import { Item } from '@xormon/common/architecture.dto';
import { LogAix } from '@xormon/entity/logAix.entity';

@Injectable()
export class LogService {

  constructor(
    @InjectRepository(Microservice) private microservicesRepository: Repository<Microservice>,
    @InjectRepository(Log) private logsRepository: Repository<Log>,
    @InjectRepository(LogAix) private aixLogsRepository: Repository<LogAix>,
    @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
  ) { }

  async listLogs(): Promise<LogItem[]> {
    let logs = [];
    const fs = require('fs');
    const files = await fs.readdirSync(App.LOGS_PATH);

    for (const file of files) {
      if (file.includes('-error-')) {
        const split = file.split('-error-', 3);
        const number = split[1].replace('.log', '');

        // core services
        if (file.includes("backend")) {
          logs.push({
            label: 'OpenStorMon ' + number,
            file: file,
            url: '/api/log/' + file.replace('.log', ''),
            type: LOG_TYPE.backend,
            path: App.LOGS_PATH + '/' + file
          });
        } else if (file.includes("metrics")) {
          logs.push({
            label: 'Metrics server ' + number,
            file: file,
            url: '/api/log/' + file.replace('.log', ''),
            type: LOG_TYPE.backend,
            path: App.LOGS_PATH + '/' + file
          });
        } else if (file.includes("tasks")) {
          logs.push({
            label: 'Tasks server ' + number,
            file: file,
            url: '/api/log/' + file.replace('.log', ''),
            type: LOG_TYPE.backend,
            path: App.LOGS_PATH + '/' + file
          });
        } else if (file.includes("health-monitor")) {
          logs.push({
            label: 'Health Monitor',
            file,
            url: '/api/log/' + file.replace('.log', ''),
            type: LOG_TYPE["health-monitor"],
            path: App.LOGS_PATH + '/' + file,
          });
        }
      }
    }
    logs.push({
      label: 'Alerting',
      file: 'alerting-error.log',
      url: '/api/log/alerting-error',
      type: LOG_TYPE.alerting,
      path: App.LOGS_PATH + '/alerting-error.log'
    });
    logs.push({
      label: 'Exporter',
      file: 'exporter-error.log',
      url: '/api/log/exporter-error',
      type: LOG_TYPE.exporter,
      path: App.LOGS_PATH + '/exporter-error.log'
    });
    if (await fs.existsSync(App.LOGS_PATH + "/mailer-error.log")) {
      logs.push({
        label: 'Mailer',
        file: 'mailer-error.log',
        url: '/api/log/mailer-error',
        type: LOG_TYPE.mailer,
        path: App.LOGS_PATH + "/mailer-error.log"
      });
    }
    if (await fs.existsSync(App.LOGS_PATH + "/alias-import-error.log")) {
      logs.push({
        label: 'Alias import',
        file: 'alias-import-error.log',
        url: '/api/log/alias-import-error',
        type: LOG_TYPE['alias-import'],
        path: App.LOGS_PATH + "/alias-import-error.log"
      });
    }
    logs.push({
      label: 'Microservices',
      file: 'microservices-error.log',
      url: '/api/log/microservices-error',
      type: LOG_TYPE.microservice,
      path: App.LOGS_PATH + "/microservices-error.log"
    });

    const microservices: any = await PM2.listServices();
    const servicesFromDB = await this.microservicesRepository.find();
    const nonMicroservices = [
      "backend", "metrics-server", "tasks-server", "analyzer", "health-monitor",
    ];
    for (const key in microservices) {
      if (nonMicroservices.includes(microservices[key]['name'])) {
        continue;
      }
      let serviceFromDB = servicesFromDB.find(ser => ser.microservice === microservices[key]['name']);
      logs.push({
        label: serviceFromDB ? serviceFromDB.label : microservices[key]['name'],
        file: microservices[key]['name'] + '-error.log',
        url: '/api/log/' + microservices[key]['name'] + '-error',
        type: LOG_TYPE.microservice,
        path: App.LOGS_PATH + "/" + microservices[key]['name'] + '-error.log',
      });
    }

    return logs;
  }

  async openLog(file: string, lines: number = 100): Promise<string> {
    let logger = new Logger(LogService.name);
    const readLastLines = require('read-last-lines');
    try {
      let log = await readLastLines.read(App.LOGS_PATH + '/' + file + '.log', lines);
      return log.split('\n').reverse().join('\n');
    } catch (error) {
      logger.warn(error);
      return null;
    }
  }

  async getAixAgentLogs(logRequest: AgentLogsRequest, request: Request): Promise<AixLogRow[]> {
    const logs = await this.aixLogsRepository.find({
      where: {
        item_id: Any(logRequest.item_ids),
        time: logRequest.start && logRequest.end
          ? Between(new Date(logRequest.start * 1000), new Date(logRequest.end * 1000))
          : undefined,
      }, order: {
        time: 'DESC'
      }
    });

    let lparItems = await this.objectItemsRepository.find({
      relations: {
        agent: true,
        parents: {
          _parent: true
        }
      }, where: {
        agent: {
          agent_id: Any(logRequest.item_ids)
        }
      }
    });

    lparItems = await ACLCheck.filterObjectItemsWithRequest(request, lparItems);

    const agentMapping = new Map<string, ObjectItem>();
    for (const item of lparItems) {
      const agentId = item.agent.agent_id;
      agentMapping.set(agentId, item);
    }

    return logs.filter(log => agentMapping.get(log.item_id)).map(log => {
      const item = agentMapping.get(log.item_id);
      const parent = item.parents?.find(p => p._parent?.subsystem === 'server')?._parent;
      return {
        sequence_number: log.sequence_number,
        item_id: log.item_id,
        time: log.time.toISOString(),
        label: item.label,
        url: URL.generate(item.hw_type, item.subsystem, item.item_id),
        logLabel: log.label,
        resource_name: log.resource_name,
        resource_type: log.resource_type,
        description: log.description,
        sense_data: log.sense_data ? Object.entries(log.sense_data).map(([key, val]) => `"${key}": ${JSON.stringify(val, null, 2)}`).join('\n') : "",
        parent: parent ? {
          label: parent.label,
          url: URL.generate(parent.hw_type, parent.subsystem, parent.item_id)
        } : undefined
      }
    })
  }

  async getLogs(logRequest: AgentLogsRequest, request: Request): Promise<AgentLogRow[]> {
    const item = await this.objectItemsRepository.findOneBy({
      item_id: In(logRequest.item_ids),
    });
    if (item && item.hw_type === 'linux') {
      return this.getAgentLogs(logRequest, request);
    }

    const logs = await this.logsRepository.find({
      where: {
        item_id: Any(logRequest.item_ids),
        time: logRequest.start && logRequest.end
          ? Between(new Date(logRequest.start * 1000), new Date(logRequest.end * 1000))
          : undefined,
        severity: (logRequest.severity && logRequest.severity !== "all") ? logRequest.severity : undefined
      }
    });

    const items = await this.objectItemsRepository.find({
      where: {
        item_id: In(logRequest.item_ids),
      }, relations: {
        parents: {
          _parent: true
        }
      }
    });

    const itemsMap = new Map<string, Item>();
    for (const item of items) {
      const mItem = addRootParent(
        ObjectItemToArchItem([item])
      )[0] as Item;
      itemsMap.set(item.item_id, mItem);
    }

    return logs.map(log => {
      const item = itemsMap.get(log.item_id);

      return {
        log_id: log.log_id,
        time: log.time.toISOString(),
        message: log.message,
        metadata: log.metadata,
        severity: log.severity,
        label: item ? item.label : 'Unknown',
        url: item ? URL.generate(item.hw_type, item.subsystem, item.item_id) : undefined,
        parent: item.root_parent
          ? {
            label: item.root_parent.label,
            url: URL.generate(item.root_parent.hw_type, item.root_parent.subsystem, item.root_parent.item_id)
          } : undefined
      } as AgentLogRow;
    });
  }

  async getAgentLogs(logRequest: AgentLogsRequest, request: Request): Promise<AgentLogRow[]> {

    // why ACL is not working here :(
    //const user = await User.getUserByRequest(request, true);
    //logRequest.item_ids = await ACLCheck.filterItemsById(user.groups.map(g => g.group_id), logRequest.item_ids);

    const logs = await this.logsRepository.find({
      where: {
        item_id: Any(logRequest.item_ids),
        time: logRequest.start && logRequest.end
          ? Between(new Date(logRequest.start * 1000), new Date(logRequest.end * 1000))
          : undefined,
        severity: (logRequest.severity && logRequest.severity !== "all") ? logRequest.severity : undefined
      }
    })

    // fetching items for the logs, faster than with relations
    const items = await this.objectItemsRepository.find({
      where: {
        item_id: Any(logRequest.item_ids)
      }, relations: {
        agent_host: {
          _item: {
            parents: {
              _parent: true
            }
          }
        },
      }
    });

    const itemsMap = new Map<string, Item>();
    for (const item of items) {
      const mItem = addRootParent(
        ObjectItemToArchItem([item.agent_host?._item ? item.agent_host._item : item])
      )[0] as Item;
      itemsMap.set(item.item_id, mItem);
    }

    return logs.map(log => {
      const item = itemsMap.get(log.item_id);

      return {
        log_id: log.log_id,
        time: log.time.toISOString(),
        message: log.message,
        metadata: log.metadata,
        severity: log.severity,
        label: item ? item.label : 'Unknown',
        url: item ? URL.generate(item.hw_type, item.subsystem, item.item_id) : undefined,
        parent: item.root_parent
          ? {
            label: item.root_parent.label,
            url: URL.generate(item.root_parent.hw_type, item.root_parent.subsystem, item.root_parent.item_id)
          } : undefined
      } as AgentLogRow;
    });
  }
}
