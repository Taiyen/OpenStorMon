import { getDataSource } from '@xormon/config/dataSource';
import { Audit as AuditEntity } from '@xormon/entity/audit.entity';
import { auditEventId } from '@xormon/entity/auditEvent.entity';
import { Request } from 'express';
import { User } from '../users/User';
import * as winston from 'winston';
import { AuditLogger } from '@xormon/service/log/WinstonLogger';
import { AuditEvent as AuditEventEntity } from "@xormon/entity/auditEvent.entity";

export class Audit {
  private static winstonLogger: winston.Logger;

  private static getLogger(): winston.Logger {
    if (!this.winstonLogger) {
      this.winstonLogger = AuditLogger('audit');
    }
    return this.winstonLogger;
  }

  static async log(
    request: Request,
    event: auditEventId,
    affected?: string,
    user_id?: number
  ): Promise<void> {

    let user = user_id ? await User.getUserById(user_id) : await User.getUserByRequest(request);

    if (!user) {
      user = await User.getUserByRequest(request);
    }
    if (!user) {
      // unable to log audit without user
      Audit.getLogger().log('warn', `Audit log skipped: unable to identify user for event ${event}`);
      if (request.body?.username) {
        const userByUsername = await User.findUserByUsername(request.body?.username);
        if (userByUsername) {
          const ip = request.ip ? request.ip.startsWith('::ffff:')
                                  ? request.ip.replace('::ffff:', '')
                                  : request.ip
                                : undefined;
          await this.doLog(userByUsername, event, undefined, ip ? ip : 'unknown');
        }
      }
      return;
    }

    const ip = request.ip ? request.ip.startsWith('::ffff:')
                            ? request.ip.replace('::ffff:', '')
                            : request.ip
                          : undefined;

    await this.doLog(user, event, affected ? affected : undefined, ip);

    const auditEventEntity = await getDataSource().getRepository(AuditEventEntity).findOneBy({
      audit_event_id: String(event),
    })

    const auditRecord = {
      timestamp: new Date().toISOString(),
      event_label: auditEventEntity.label,
      event_category: auditEventEntity.category,
      event_description: auditEventEntity.text,
      username: user.username,
      user_id: user.user_id,
      ip,
      affected: affected ? affected : undefined,
    };

    this.getLogger().log('info', auditRecord);
  }

  static async doLog(user, event: auditEventId, affected?: string, ip?: string): Promise<void> {
     await getDataSource().getRepository(AuditEntity).save({
      user_id: user.user_id,
      event: event,
      affected: affected ? affected : undefined,
      ip,
    });
  }
}

