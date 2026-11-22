import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Backend, backendType } from '@entity/backend.entity';
import { App } from '@xormon/service/configuration/App';
import { PM } from '@xormon/service/configuration/PM';
import { Repository } from 'typeorm';

@Injectable()
export class BackendTask {
  private logger = new Logger(BackendTask.name);
  private LIMIT: number = 20 * 60; // 20 minutes

  constructor(
    @InjectRepository(Backend) private backendRepository: Repository<Backend>,
  ) { }

  @Cron(CronExpression.EVERY_5_MINUTES)
  async handleInterval() {

    if (!PM.isRunning()) {
      return;
    }

    // check pm2 process
    if (!await PM.shouldILive()) {
      console.error("process manager process is not synchronized, kill the process");
      await PM.commitSuicide();
    }

    const nodeId = App.getId();

    // update echoed time
    await this.backendRepository.update(nodeId, {
      echoed: Math.floor(Date.now() / 1000),
    });

    if (await App.isDebug()) {
      return;
    }

    // check actual master node (only in dev)
    if (!App.isProduction()) {
      const master = await this.findMasterNode();
      if (!master || (master && Math.floor(Date.now() / 1000) - master.echoed >= this.LIMIT && master.uuid !== nodeId)) {
        await App.setMaster();
      }
    }
  }

  async findMasterNode() {
    return this.backendRepository.findOneBy({ type: backendType.MASTER });
  }
}
