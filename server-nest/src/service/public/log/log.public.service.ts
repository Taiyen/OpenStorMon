import { HttpStatus, Injectable } from '@nestjs/common';
import { Request } from 'express';
import { In } from 'typeorm';
import { AgentLogRow, AixLogRow } from '@dto/log.dto';
import { getDataSource } from '../../../config/dataSource';
import { Log } from '../../../entity/log.entity';
import { LogAix } from '../../../entity/logAix.entity';
import { ObjectItem } from '../../../entity/objectItem.entity';
import { XormonException } from '../../../exception/xormon.exception';
import { ACLCheck } from '../../acl/ACLCheck';
import { LogService } from '../../log/log.service';
import { osAgentLogId } from '../../log/os-agent-log-target';
import type { PublicCaller } from '../common/public-caller';
import { PublicItemResolver, PublicSubject } from '../common/public-item.resolver';

export type PublicLogsRequest = {
  item_ids?: (string | number)[];
  names?: string[];
  subject?: PublicSubject;
  start: number;
  end: number;
  severity?: string;
  source?: 'aix' | 'agent';
};

export type PublicLogsData = {
  items: AgentLogRow[] | AixLogRow[];
  reason?: 'os_agent_not_present';
};

type LogTarget = {
  item: ObjectItem;
  logId: string;
};

@Injectable()
export class LogPublicService {
  constructor(
    private readonly logService: LogService,
    private readonly itemResolver: PublicItemResolver,
  ) {}

  async query(caller: PublicCaller, body: PublicLogsRequest, request?: Request): Promise<PublicLogsData> {
    // AIX error log rows carry no severity at all, so a filter here could only pretend to work.
    if (body.source === 'aix' && body.severity && body.severity !== 'all') {
      throw new XormonException('AIX log rows have no severity; drop the filter or ask the agent log', HttpStatus.BAD_REQUEST);
    }

    const subject = body.subject ? await this.itemResolver.validateSubject(body.subject) : undefined;
    const items = await this.loadItems(caller, body, subject);
    const targets = items.map((item) => this.targetFor(item, body.source)).filter((row): row is LogTarget => row != null);

    if (targets.length === 0) {
      return { items: [], reason: 'os_agent_not_present' };
    }

    const logRequest = {
      item_ids: targets.map((row) => row.logId),
      start: body.start,
      end: body.end,
      severity: body.severity,
    };

    const rows = body.source === 'aix'
      ? await this.logService.getAixAgentLogs(logRequest, request)
      : await this.logService.getLogs(logRequest, request);

    if (rows.length === 0 && !(await this.everWroteRows(targets, body.source))) {
      return { items: [], reason: 'os_agent_not_present' };
    }
    return { items: rows };
  }

  private async loadItems(caller: PublicCaller, body: PublicLogsRequest, subject?: PublicSubject): Promise<ObjectItem[]> {
    const hasIds = Array.isArray(body.item_ids) && body.item_ids.length > 0;
    const hasNames = Array.isArray(body.names) && body.names.length > 0;
    if (!hasIds && !hasNames && !subject) {
      throw new XormonException('Give item_ids, names or a subject', HttpStatus.BAD_REQUEST);
    }

    const ids = new Set<string>();
    if (hasNames) {
      for (const item of await this.itemResolver.resolveNames(caller, body.names, subject)) {
        ids.add(item.item_id);
      }
    }
    if (subject && !hasIds && !hasNames) {
      for (const item of await this.itemResolver.itemsOfSubject(caller, subject)) {
        ids.add(item.item_id);
      }
    }
    if (hasIds) {
      const wanted = body.item_ids.map((id) => String(id));
      const repo = getDataSource().getRepository(ObjectItem);
      const byItem = await repo.find({
        where: { item_id: In(wanted) },
        relations: { agent: true, hw_type_entity: true },
      });
      const leftover = wanted.filter((id) => !byItem.some((item) => item.item_id === id));
      const byAgent = leftover.length
        ? await repo.find({
          where: { agent: { agent_id: In(leftover) } },
          relations: { agent: true, hw_type_entity: true },
        })
        : [];
      const found = [...byItem, ...byAgent];
      const visible = new Set(await ACLCheck.filterItems(caller.group_ids, found.map((item) => item.item_id)));
      for (const item of found) {
        if (visible.has(item.item_id)) {
          ids.add(item.item_id);
        }
      }
    }

    if (ids.size === 0) {
      return [];
    }
    return getDataSource().getRepository(ObjectItem).find({
      where: { item_id: In(Array.from(ids)) },
      relations: { agent: true, hw_type_entity: true },
    });
  }

  private targetFor(item: ObjectItem, source?: 'aix' | 'agent'): LogTarget | null {
    // AIX rows are always written by the agent of the LPAR, never under the item itself.
    const logId = source === 'aix' ? item.agent?.agent_id : osAgentLogId(item);
    return logId ? { item, logId } : null;
  }

  // an empty window doesn't mean "nothing here" — check whether the agent ever wrote a row at all, like the log page does
  private async everWroteRows(targets: LogTarget[], source?: 'aix' | 'agent'): Promise<boolean> {
    const repo = getDataSource().getRepository(source === 'aix' ? LogAix : Log);
    return (await repo.findOne({ where: { item_id: In(targets.map((row) => row.logId)) } })) != null;
  }
}
