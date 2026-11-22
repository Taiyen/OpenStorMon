import { Injectable } from '@nestjs/common';
import { In, IsNull, LessThanOrEqual, MoreThanOrEqual } from 'typeorm';
import { getDataSource } from '../../../config/dataSource';
import { Status, StatusType } from '../../../entity/healthStatus.entity';
import { HealthStatusHistory } from '../../../entity/healthStatusHistory.entity';
import { ObjectItem } from '../../../entity/objectItem.entity';
import { ACLCheck } from '../../acl/ACLCheck';
import { PublicItemResolver } from '../common/public-item.resolver';
import type { PublicCaller } from '../common/public-caller';

export type HealthHistoryRequest = {
  item_ids?: string[];
  start?: number;
  end?: number;
  statuses?: string[];
};

type Stamp = number | null;
export type HealthHistoryEvent = { status: string; started_at: Stamp; ended_at: Stamp; reason: string | null };
export type HealthHistoryRow = {
  item_id: string;
  label: string;
  hw_type: string;
  subsystem: string;
  // problem periods that began inside the window
  changes: number;
  // problem periods overlapping the window, also those that began before it
  periods: number;
  // per state, the milliseconds of the window the object spent in it
  ms_in_state: Record<string, number>;
  events: HealthHistoryEvent[];
  events_total: number;
};

const ADMIN_GROUP = 1;
const DAY_MS = 24 * 3600 * 1000;
export const DEFAULT_DAYS = 30;
export const EVENTS_KEPT = 50;
export const EVENTS_READ = 5000;
export const PROBLEM_STATES = [Status.WARNING, Status.ERROR, Status.UNKNOWN] as string[];

/** NG's recorded health of objects over a window: the problem periods it kept (warning, error, unknown), read only. */
@Injectable()
export class HealthHistoryPublicService {
  constructor(private readonly itemResolver: PublicItemResolver) {}

  async read(caller: PublicCaller, body: HealthHistoryRequest = {}): Promise<HealthHistoryRow[]> {
    const end = typeof body.end === 'number' ? body.end : Date.now();
    const start = typeof body.start === 'number' ? Math.min(body.start, end) : end - DEFAULT_DAYS * DAY_MS;
    const statuses = body.statuses?.length ? Array.from(new Set(body.statuses.map(String))) : PROBLEM_STATES;
    const ids = Array.from(new Set((body.item_ids ?? []).map(String)));
    // every asked id must be visible (403 otherwise); without ids only the objects the caller may see are answered
    const asked = ids.length ? await this.itemResolver.requireVisibleByIds(caller, ids) : null;
    const base = {
      type: StatusType.HEALTH, silent: false, status: In(statuses), createdAt: LessThanOrEqual(new Date(end)),
      ...(asked ? { item_id: In(asked.map((item) => item.item_id)) } : {}),
    };
    // a period still open, or one that ended inside the window, however long before it began
    const events = await getDataSource().getRepository(HealthStatusHistory).find({
      where: [{ ...base, endedAt: IsNull() }, { ...base, endedAt: MoreThanOrEqual(new Date(start)) }],
      order: { createdAt: 'DESC' },
      take: EVENTS_READ,
    });
    const found = Array.from(new Set(events.map((row) => row.item_id)));
    const named = asked
      ? new Map(asked.map((item): [string, Named] => [item.item_id, { label: item.label, hw_type: item.hw_type, subsystem: item.subsystem }]))
      : await this.visibleNamed(caller, found);
    const byItem = new Map<string, HealthStatusHistory[]>();
    for (const row of events) {
      if (named.has(row.item_id)) {
        byItem.set(row.item_id, [...(byItem.get(row.item_id) ?? []), row]);
      }
    }
    const rows = [...byItem.entries()].map(([itemId, held]) => toRow(itemId, named.get(itemId), held, start, end));
    // the asked objects with no recorded period are answered too: their history in the window is empty
    for (const item of asked ?? []) {
      if (!byItem.has(item.item_id)) {
        rows.push(toRow(item.item_id, named.get(item.item_id), [], start, end));
      }
    }
    return rows.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
  }

  // the objects of the read the caller may see, with NG's names; deleted objects are not named
  private async visibleNamed(caller: PublicCaller, ids: string[]): Promise<Map<string, Named>> {
    if (!ids.length) {
      return new Map();
    }
    const allowed = caller.group_ids.includes(ADMIN_GROUP) ? ids : await ACLCheck.filterItems(caller.group_ids, ids);
    if (!allowed.length) {
      return new Map();
    }
    // alias is selected too: NG's object subscriber puts the alias in place of the label after a load, and an alias
    // left out of the select reads as undefined, which would wipe the label
    const items = await getDataSource().getRepository(ObjectItem).find({
      select: { item_id: true, label: true, alias: true, hw_type: true, subsystem: true },
      where: { item_id: In(allowed) },
    });
    return new Map(items.map((item): [string, Named] => [item.item_id, { label: item.label, hw_type: item.hw_type, subsystem: item.subsystem }]));
  }
}

type Named = { label: string; hw_type: string; subsystem: string };

function toRow(itemId: string, named: Named | undefined, held: HealthStatusHistory[], start: number, end: number): HealthHistoryRow {
  const msInState: Record<string, number> = {};
  let changes = 0;
  for (const row of held) {
    const began = msOf(row.createdAt) ?? start;
    const ended = msOf(row.endedAt) ?? end;
    if (began >= start) {
      changes += 1;
    }
    const overlap = Math.max(0, Math.min(end, ended) - Math.max(start, began));
    const status = String(row.status);
    msInState[status] = (msInState[status] ?? 0) + overlap;
  }
  return {
    item_id: itemId,
    label: named?.label ?? itemId,
    hw_type: named?.hw_type ?? '',
    subsystem: named?.subsystem ?? '',
    changes,
    periods: held.length,
    ms_in_state: msInState,
    events: held.slice(0, EVENTS_KEPT).map((row) => ({
      status: String(row.status), started_at: msOf(row.createdAt), ended_at: msOf(row.endedAt), reason: textOf(row.reason),
    })),
    events_total: held.length,
  };
}

function msOf(value: Date | string | number | null | undefined): Stamp {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const ms = value instanceof Date ? value.getTime() : typeof value === 'number' ? value : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function textOf(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const text = String(value).split('\n').map((line) => line.trim()).filter(Boolean).join('; ');
  return text || null;
}
