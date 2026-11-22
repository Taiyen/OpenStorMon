import { HttpStatus, Injectable } from '@nestjs/common';
import type { PublicAlertEventDTO, PublicAlertEventsDataDTO } from './alert-events.public.dto';
import { XormonException } from '../../../exception/xormon.exception';
import { ACLCheck } from '../../acl/ACLCheck';
import { AlertingService } from '../../alerting/alerting.service';
import { MetricsWrapper } from '../../metrics/MetricsWrapper';
import type { PublicCaller } from '../common/public-caller';
import { PublicItemResolver } from '../common/public-item.resolver';
import { getDataSource } from '../../../config/dataSource';
import { ObjectItem } from '../../../entity/objectItem.entity';
import { PublicObjectDisplay, PublicObjectKeys } from '../architecture/object-display.public';

export type PublicAlertEventsQuery = {
  from: string;
  to: string;
  level?: string;
  item_ref?: string;
  item_hw_type?: string;
  item_subsystem?: string;
  class?: string;
  hw_type?: string;
  subsystem?: string;
  count?: boolean;
  page?: number;
  limit?: number;
};

type HistoryEvent = Awaited<ReturnType<AlertingService['getAlertingHistory']>>[number];
type HistoryItem = Awaited<ReturnType<AlertingService['getAlertingHistoryItemsByIds']>>[number];

@Injectable()
export class AlertEventsPublicService {
  constructor(
    private readonly alertingService: AlertingService,
    private readonly itemResolver: PublicItemResolver,
  ) {}

  async query(caller: PublicCaller, query: PublicAlertEventsQuery): Promise<PublicAlertEventsDataDTO> {
    const from = parseInstant(query.from, 'from');
    const to = parseInstant(query.to, 'to');
    if (from.getTime() >= to.getTime()) {
      throw new XormonException('from must be earlier than to', HttpStatus.BAD_REQUEST);
    }

    const kind = query.class || query.hw_type || query.subsystem
      ? await this.itemResolver.validateSubject({
        class: query.class,
        hw_type: query.hw_type,
        subsystem: query.subsystem,
      })
      : undefined;

    const itemFilter = query.item_ref
      ? await this.resolveItemRef(caller, query)
      : undefined;

    const history = await this.alertingService.getAlertingHistory(caller.user_id, caller.group_ids, from, to);
    const leveled = query.level ? history.filter((event) => event.level === query.level) : history;

    const items = await this.alertingService.getAlertingHistoryItemsByIds(leveled.map((event) => event.alerting_history_id));
    const byEvent = groupItems(items);
    const allItemIds = Array.from(new Set(items.map((row) => row.item_id)));
    const allowed = new Set(allItemIds.length ? await ACLCheck.filterItems(caller.group_ids, allItemIds) : []);

    const hasItemOrKindFilter = Boolean(itemFilter || kind);
    const events: PublicAlertEventDTO[] = [];
    for (const event of leveled) {
      const rows = byEvent.get(event.alerting_history_id) ?? [];
      const hidden = rows.filter((row) => !allowed.has(row.item_id)).length;
      let visible = rows.filter((row) => allowed.has(row.item_id) && row._item);
      if (itemFilter) {
        visible = visible.filter((row) => row.item_id === itemFilter.item_id);
      }
      if (kind) {
        visible = visible.filter((row) => matchesKind(row._item, kind));
      }
      if (hasItemOrKindFilter && visible.length === 0) {
        continue;
      }
      events.push(await this.toEvent(event, visible, hidden));
    }

    events.sort((a, b) => b.triggered.localeCompare(a.triggered));
    const fromIso = from.toISOString();
    const toIso = to.toISOString();
    if (query.count) {
      return { from: fromIso, to: toIso, count: events.length };
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 200;
    const start = (page - 1) * limit;
    return {
      from: fromIso,
      to: toIso,
      count: events.length,
      page,
      limit,
      events: await withItemDisplay(events.slice(start, start + limit)),
    };
  }

  /** Current product activity, not historical firings or a guessed resolved lifecycle. */
  async active(caller: PublicCaller, query: Omit<PublicAlertEventsQuery, 'from' | 'to'>) {
    const kind = query.class || query.hw_type || query.subsystem
      ? await this.itemResolver.validateSubject({ class: query.class, hw_type: query.hw_type, subsystem: query.subsystem })
      : undefined;
    const itemFilter = query.item_ref ? await this.resolveItemRef(caller, query) : undefined;
    const groups = await this.alertingService.getAlertGroupsWithoutSpecs(caller.user_id, caller.group_ids);
    const events = [];
    for (const group of groups) {
      if (group.disabled) continue;
      if (kind && ((kind.class && group.class && group.class !== kind.class) || (kind.hw_type && group.hw_type && group.hw_type !== kind.hw_type)
          || (kind.subsystem && group.subsystem && group.subsystem !== kind.subsystem))) continue;
      for (const rule of group.alerts ?? []) {
        if (query.level && rule.level !== query.level) continue;
        const current = await this.alertingService.getAlertWithActiveItems(rule.alerting_id, caller.user_id, caller.group_ids);
        const active = current.items.filter(item => item.isActive);
        const ids = [...new Set(active.map(item => item.item_id))];
        const allowed = new Set(ids.length ? await ACLCheck.filterItems(caller.group_ids, ids) : []);
        const objects = await this.itemResolver.requireVisibleByIds(caller, [...allowed]);
        const visibleObjects = new Map(objects.filter(item => !kind || ((!kind.class || item.class === kind.class)
          && (!kind.hw_type || item.hw_type === kind.hw_type) && (!kind.subsystem || item.subsystem === kind.subsystem)))
          .map(item => [item.item_id, item]));
        const visible = active.filter(item => visibleObjects.has(item.item_id) && (!itemFilter || item.item_id === itemFilter.item_id));
        if (!visible.length) continue;
        events.push({ alerting_id: current.alerting_id, state: 'active', level: current.level,
          metric: await lookupMetric(group.hw_type, group.subsystem, current.metric), limit: current.limit,
          triggered: new Date(Math.max(...visible.map(item => item.triggered))).toISOString(),
          alerting_group: { alerting_group_id: group.alerting_group_id, label: group.label,
            class: group.class, hw_type: group.hw_type, subsystem: group.subsystem, disabled: group.disabled },
          items: visible.map(item => ({ item_id: item.item_id, label: visibleObjects.get(item.item_id).label, hw_type: visibleObjects.get(item.item_id).hw_type,
            subsystem: visibleObjects.get(item.item_id).subsystem, overlimit: item.value, triggered: new Date(item.triggered).toISOString() })) });
      }
    }
    events.sort((a, b) => b.triggered.localeCompare(a.triggered) || a.alerting_id.localeCompare(b.alerting_id));
    const page = query.page ?? 1, limit = query.limit ?? 200;
    return { as_of: new Date().toISOString(), state: 'active', activity_semantics: 'product_repeat_window',
      count: events.length, page, limit, ...(query.count ? {} : { events: await withItemDisplay(events.slice((page - 1) * limit, page * limit)) }) };
  }

  private async resolveItemRef(caller: PublicCaller, query: Omit<PublicAlertEventsQuery, 'from' | 'to'>) {
    const byId = await getDataSource().getRepository(ObjectItem).findOneBy({ item_id: query.item_ref });
    if (byId) {
      const [item] = await this.itemResolver.requireVisibleByIds(caller, [byId.item_id]);
      return item;
    }
    const subject = query.item_hw_type || query.item_subsystem
      ? await this.itemResolver.validateSubject({ hw_type: query.item_hw_type, subsystem: query.item_subsystem })
      : undefined;
    const [item] = await this.itemResolver.resolveNames(caller, [query.item_ref], subject);
    return item;
  }

  private async toEvent(event: HistoryEvent, visible: HistoryItem[], itemsDropped: number): Promise<PublicAlertEventDTO> {
    const group = event._alerting_group;
    const metric = await lookupMetric(group?.hw_type, group?.subsystem, event.metric);
    return {
      alerting_history_id: event.alerting_history_id,
      triggered: event.triggeredAt.toISOString(),
      level: event.level,
      metric,
      limit: event.limit,
      targets: [...new Set(event.targets ?? [])],
      alerting_group: {
        alerting_group_id: event.alerting_group_id,
        label: group?.label ?? '',
        alert_type: group?.alertType ?? '',
        class: group?.class,
        hw_type: group?.hw_type,
        subsystem: group?.subsystem,
        group_id: group?.group_id,
      },
      items: visible.map((row) => ({
        item_id: row.item_id,
        label: row._item.label,
        hw_type: row._item.hw_type,
        subsystem: row._item.subsystem,
        overlimit: row.overlimit,
      })),
      items_count: event.count ?? 0,
      items_dropped: itemsDropped,
    };
  }
}

// Decorates all events' items in one batch, however many events there are.
async function withItemDisplay<E extends { items: PublicObjectKeys[] }>(events: E[]): Promise<E[]> {
  const display = await PublicObjectDisplay.for(events.flatMap((event) => event.items));
  return events.map((event) => ({ ...event, items: event.items.map((item) => display.decorate(item)) }));
}

function parseInstant(value: string, field: string): Date {
  if (value == null || String(value).trim() === '') {
    throw new XormonException(`${field} is required`, HttpStatus.BAD_REQUEST);
  }
  const text = String(value).trim();
  if (/^\d+$/.test(text)) {
    const parsed = new Date(Number(text));
    if (Number.isNaN(parsed.getTime())) {
      throw new XormonException(`${field} is not a valid time`, HttpStatus.BAD_REQUEST);
    }
    return parsed;
  }
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) {
    throw new XormonException(`${field} is not a valid time`, HttpStatus.BAD_REQUEST);
  }
  return parsed;
}

function groupItems(items: HistoryItem[]): Map<string, HistoryItem[]> {
  const byEvent = new Map<string, HistoryItem[]>();
  for (const row of items) {
    const list = byEvent.get(row.alerting_history_id) ?? [];
    list.push(row);
    byEvent.set(row.alerting_history_id, list);
  }
  return byEvent;
}

function matchesKind(item: { hw_type?: string; subsystem?: string; hw_type_entity?: { class?: string } }, kind: { class?: string; hw_type?: string; subsystem?: string }): boolean {
  if (kind.hw_type && item.hw_type !== kind.hw_type) {
    return false;
  }
  if (kind.subsystem && item.subsystem !== kind.subsystem) {
    return false;
  }
  if (kind.class && item.hw_type_entity?.class !== kind.class) {
    return false;
  }
  return true;
}

async function lookupMetric(hwType: string | undefined, subsystem: string | undefined, key: string): Promise<{ key: string; label?: string; unit?: string }> {
  if (!hwType || !subsystem) {
    return { key };
  }
  try {
    const found = await MetricsWrapper.getMetricFindClass(hwType, subsystem, key);
    return {
      key,
      ...(found?.label ? { label: found.label } : {}),
      ...(found?.unit ? { unit: String(found.unit) } : {}),
    };
  } catch {
    return { key };
  }
}
