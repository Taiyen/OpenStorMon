import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import * as winston from 'winston';
import { exec } from 'child_process';
import { promisify } from 'util';
import { LoggerFactory } from '@xormon/service/log/WinstonLogger';

const execAsync = promisify(exec);

@Injectable()
export class InternalMonitoringTask implements OnApplicationShutdown {
  private winstonLogger: winston.Logger;

  constructor() {
    this.winstonLogger = LoggerFactory('openFiles');
  }

  async getOpenFilesCount() {
    try {
      if (!(await this.isLsofAvailable())) {
        this.winstonLogger.warn('lsof command not found. Skipping open files monitoring.');
        this.winstonLogger.info('Open files total = N/A');
        return;
      }

      const username = (await execAsync("whoami")).stdout.trim();
      const openFilesTotal = await this.safeExecCount(`lsof -n -u ${username}`);

      this.winstonLogger.info(`Open files total = ${this.formatCount(openFilesTotal)}`);
    } catch (error) {
      this.winstonLogger.error("Error while executing monitoring command", { error });
    }
  }

  async isLsofAvailable(): Promise<boolean> {
    try {
      await execAsync("command -v lsof");
      return true;
    } catch {
      return false;
    }
  }

  async safeExecCount(cmd: string): Promise<number> {
    try {
      const { stdout } = await execAsync(`${cmd} | wc -l`);
      return parseInt(stdout.trim(), 10);
    } catch (error) {
      this.winstonLogger.warn(`Command failed: ${cmd}`, { error });
      return -1; // err value
    }
  }

  formatCount(count: number): string {
    return count === -1 ? 'N/A' : count.toString();
  }

  onApplicationShutdown(signal?: string) {
    this.winstonLogger.close();
  }
}