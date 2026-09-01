import { Injectable, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { getDataSource } from '@xormon/config/dataSource';
import { MicroserviceVariables } from '@xormon/entity/microserviceVariables.entity';
import { App } from '@xormon/service/configuration/App';
import { LoggerFactory } from '@xormon/service/log/WinstonLogger';
import * as winston from 'winston';
import { getCurrentProcessId, getMasterProcessId } from './task-queue/masterProcess';

@Injectable()
export class OSAgentTask implements OnApplicationShutdown {

  private winstonLogger: winston.Logger;
  private fs = require('fs');
  private isMaster: boolean = null;

  constructor() {
    this.winstonLogger = LoggerFactory('os-agent');
  }

  onApplicationShutdown(signal?: string) {
    this.winstonLogger.close();
  }

  setIsMaster(isMaster: boolean) {
    this.isMaster = isMaster;
  }

  //@Cron(CronExpression.EVERY_MINUTE)
  async runOSAgent() {
    if (this.isMaster === null) {
      this.setIsMaster(await getMasterProcessId() === getCurrentProcessId());
    }
    if (!this.isMaster) {
      return;
    }
    try {
      if (await this.fs.existsSync(App.ROOT_PATH + "/server-nest/os-agent")) {

        const msVariable = await getDataSource().getRepository(MicroserviceVariables).findOneBy({
          hw_type: 'linux',
          key: 'PORT'
        })
        const port = msVariable ? msVariable.value : '8162';

        const process = require('child_process');
        const agent = process.spawn('perl', ['lpar2rrd-agent.pl', `localhost:${port}`], {
          cwd: App.ROOT_PATH + "/server-nest/os-agent",
          timeout: 1000 * 60 * 5 // 5 minutes
        });

        agent.stdout.on('data', (data) => {
          this.winstonLogger.log("info", data.toString());
        });

        agent.stderr.on('data', (data) => {
          this.winstonLogger.error(data.toString());
        });
      }
    } catch (e) {
      this.winstonLogger.error("[OS-AGENT] Error: " + e);
    }
  }
}
