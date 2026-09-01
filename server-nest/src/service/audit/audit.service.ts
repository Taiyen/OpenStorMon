import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Audit } from '@xormon/entity/audit.entity';
import { Repository } from 'typeorm';
import { AuditEvent } from "@xormon/entity/auditEvent.entity";

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(Audit) private auditRepository: Repository<Audit>
  ) {}

  async getAuditByTime(start: number, end: number) {
    const startTime = new Date(start * 1000);
    const endTime = new Date(end * 1000);

    return await this.auditRepository
      .createQueryBuilder('audit')
      .leftJoinAndSelect('audit.user', 'user')
      .leftJoinAndSelect('audit._event', '_event')
      .where('audit.time >= :start', { start: startTime.toISOString() })
      .andWhere('audit.time <= :end', { end: endTime.toISOString() })
      .getMany();
  }
}
