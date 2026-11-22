import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LogAix } from '@entity/logAix.entity';
import { Log } from '@entity/log.entity';
import { Repository } from 'typeorm';

@Injectable()
export class LogService {

  constructor(
    @InjectRepository(LogAix) private logAixRepository: Repository<LogAix>,
    @InjectRepository(Log) private logOsagentRepository: Repository<Log>,
  ) { }

  async saveAixLogs(logs: LogAix[]): Promise<void> {
    await this.logAixRepository.save(logs);
  }

  async saveOsagentLogs(logs: Log[]): Promise<void> {
    await this.logOsagentRepository.save(logs);
  }
}
