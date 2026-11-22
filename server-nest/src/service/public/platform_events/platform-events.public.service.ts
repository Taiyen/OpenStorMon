import { HttpStatus, Injectable } from '@nestjs/common';
import type { Item } from '@dto/architecture.dto';
import { ClassKey } from '@const/class.constants';
import { getDataSource } from '../../../config/dataSource';
import { ObjectItem } from '../../../entity/objectItem.entity';
import { XormonException } from '../../../exception/xormon.exception';
import { ACLCheck } from '../../acl/ACLCheck';
import { ObjectItemToArchItem } from '../../metrics/Definitions';
import { MetricsWrapper } from '../../metrics/MetricsWrapper';
import { PublicObjectDisplay } from '../architecture/object-display.public';
import type { PublicCaller } from '../common/public-caller';
import { PublicItemResolver } from '../common/public-item.resolver';
import {
  DEFAULT_PAGE_LIMIT, MAX_SOURCE_ITEMS, PlatformEventObject, PlatformEventRow, PlatformEventsData, PlatformEventSource,
  PlatformEventsRequest,
} from './platform-events.public.dto';
import {
  EventFilters, EventSource, FACET_VALUES, facetSql, keptSql, kindsInUseSql, lastBeforeSql, matchedSql, pageSql, Sql,
} from './platform-events.query';

type Table = { type: string; label: string; columns: string[] };
type Held = { table: Table; items: Item[]; source: EventSource; applies: boolean };
type Row = Record<string, unknown>;

/** The events NG keeps from the devices themselves in its events table, as the caller may see them. */
@Injectable()
export class PlatformEventsPublicService {
  constructor(private readonly itemResolver: PublicItemResolver) {}

  async query(caller: PublicCaller, body: PlatformEventsRequest): Promise<PlatformEventsData> {
    const from = instant(body.from, 'from');
    const to = instant(body.to, 'to');
    if (from && to && from.getTime() >= to.getTime()) {
      throw new XormonException('from must be earlier than to', HttpStatus.BAD_REQUEST);
    }
    const order = body.order ?? 'newest_first';
    const page = body.page ?? 1;
    const limit = body.limit ?? DEFAULT_PAGE_LIMIT;
    const items = await this.itemsOf(caller, body);
    const { held, without } = tablesOf(items, body);
    const filters: EventFilters = { from, to, text: body.text };
    const active = held.filter((one) => one.applies);

    const [kept, matched, before] = held.length ? await Promise.all([
      rows(keptSql(held.map((one) => one.source))),
      active.length ? rows(matchedSql(active.map((one) => one.source), filters)) : Promise.resolve([]),
      active.length && from ? rows(lastBeforeSql(active.map((one) => one.source), filters, from)) : Promise.resolve([]),
    ]) : [[], [], []];
    const display = await PublicObjectDisplay.for(items.map((item) => keysOf(item)));
    const sources: PlatformEventSource[] = [];
    for (const one of held) {
      const keptRow = kept.find((row) => row.type === one.table.type);
      const matchedRow = matched.find((row) => row.type === one.table.type);
      const beforeRow = before.find((row) => row.type === one.table.type);
      sources.push({
        type: one.table.type,
        label: one.table.label,
        columns: [...one.table.columns],
        kinds: kindsOf(one.items),
        items: one.items.slice(0, MAX_SOURCE_ITEMS).map((item) => objectOf(item, display)),
        items_total: one.items.length,
        kept: { count: numberOf(keptRow?.count), first: iso(keptRow?.first), last: iso(keptRow?.last) },
        matched: numberOf(matchedRow?.count),
        match_applies: one.applies,
        last_before: iso(beforeRow?.at),
        ...(body.facets ? { facets: await facetsOf(one) } : {}),
      });
    }
    const count = sources.reduce((sum, one) => sum + one.matched, 0);
    const data: PlatformEventsData = {
      from: from ? from.toISOString() : null,
      to: to ? to.toISOString() : null,
      order,
      count,
      page,
      limit,
      sources,
      without_table: without.map((item) => ({
        item_id: item.item_id, label: item.label, class: item.class ?? null, hw_type: item.hw_type ?? '',
        subsystem: item.subsystem ?? '',
      })),
    };
    if (body.count) {
      return data;
    }
    const events = active.length && count > (page - 1) * limit
      ? await rows(pageSql(active.map((one) => one.source), filters, order, (page - 1) * limit, limit))
      : [];
    const byId = new Map(items.map((item): [string, Item] => [item.item_id, item]));
    const columnsOf = new Map(held.map((one): [string, string[]] => [one.table.type, one.table.columns]));
    data.events = events.map((row) => eventOf(row, byId, columnsOf));
    return data;
  }

  // every asked id must be visible to the caller; a kind or nothing reads the visible objects of kinds with a table
  private async itemsOf(caller: PublicCaller, body: PlatformEventsRequest): Promise<Item[]> {
    if (body.item_ids?.length) {
      return this.itemResolver.requireVisibleByIds(caller, body.item_ids);
    }
    const subject = body.subject ? await this.itemResolver.validateSubject(body.subject) : undefined;
    const kinds = (await rows(kindsInUseSql())).filter((row) => (!subject?.class || row.class === subject.class)
      && (!subject?.hw_type || row.hw_type === subject.hw_type)
      && (!subject?.subsystem || row.subsystem === subject.subsystem)
      && !!MetricsWrapper.getEventTables(String(row.class) as ClassKey, String(row.hw_type), String(row.subsystem))?.length);
    if (!kinds.length) {
      return [];
    }
    // TypeORM leaves soft-deleted objects out, so their events are never read
    const found = await getDataSource().getRepository(ObjectItem).find({
      where: kinds.map((row) => ({ hw_type: String(row.hw_type), subsystem: String(row.subsystem) })),
      relations: { hw_type_entity: true },
    });
    const visible = new Set(found.length ? await ACLCheck.filterItems(caller.group_ids, found.map((item) => item.item_id)) : []);
    return ObjectItemToArchItem(found.filter((item) => visible.has(item.item_id))).filter((item): item is Item => !!item);
  }
}

function tablesOf(items: Item[], body: PlatformEventsRequest): { held: Held[]; without: Item[] } {
  const byType = new Map<string, Held>();
  const without: Item[] = [];
  for (const item of items) {
    const all = eventTables(item) ?? [];
    if (!all.length) {
      without.push(item);
    }
    const declared = all.filter((table) => !body.type || table.type === body.type);
    for (const table of declared) {
      const held = byType.get(table.type) ?? { table, items: [], source: { type: table.type, itemIds: [] }, applies: true };
      held.items.push(item);
      held.source.itemIds.push(item.item_id);
      byType.set(table.type, held);
    }
  }
  const held = [...byType.values()];
  if (body.match?.length) {
    for (const one of held) {
      const match = body.match
        .map((entry) => ({ index: one.table.columns.indexOf(entry.column) + 1, values: entry.values }))
        .filter((entry) => entry.index > 0);
      one.source.match = match;
      one.applies = match.length > 0;
    }
  }
  // only an asked object is said to keep no table; a kind read lists only objects that have events
  return { held, without: body.item_ids?.length ? without : [] };
}

function eventTables(item: Item): Table[] | null {
  if (!item.class || !item.hw_type || !item.subsystem) {
    return null;
  }
  return MetricsWrapper.getEventTables(item.class as ClassKey, item.hw_type, item.subsystem);
}

async function facetsOf(one: Held): Promise<PlatformEventSource['facets']> {
  const out: PlatformEventSource['facets'] = [];
  for (const [at, column] of one.table.columns.entries()) {
    const found = await rows(facetSql(one.source, at + 1));
    out.push({
      column,
      values: found.slice(0, FACET_VALUES).map((row) => ({ value: row.value == null ? null : String(row.value), count: numberOf(row.count) })),
      complete: found.length <= FACET_VALUES,
    });
  }
  return out;
}

function eventOf(row: Row, byId: Map<string, Item>, columnsOf: Map<string, string[]>): PlatformEventRow {
  const item = byId.get(String(row.item_id));
  const data = Array.isArray(row.data) ? row.data.map((value) => (value == null ? null : String(value))) : [];
  const columns = columnsOf.get(String(row.type)) ?? [];
  return {
    event_id: numberOf(row.event_id),
    type: String(row.type),
    item_id: String(row.item_id),
    label: item?.label ?? '',
    hw_type: item?.hw_type ?? '',
    subsystem: item?.subsystem ?? '',
    time: iso(row.time) ?? '',
    data: data.map((value) => value ?? ''),
    fields: columns.map((column, at) => ({ column, value: data[at] ?? null })),
  };
}

function kindsOf(items: Item[]): PlatformEventSource['kinds'] {
  const seen = new Map<string, PlatformEventSource['kinds'][number]>();
  for (const item of items) {
    seen.set(`${item.hw_type}/${item.subsystem}`, { class: item.class ?? null, hw_type: item.hw_type ?? '', subsystem: item.subsystem ?? '' });
  }
  return [...seen.values()];
}

function keysOf(item: Item) {
  return { item_id: item.item_id, hw_type: item.hw_type, subsystem: item.subsystem, class: item.class ?? null };
}

function objectOf(item: Item, display: PublicObjectDisplay): PlatformEventObject {
  return {
    item_id: item.item_id, label: item.label, class: item.class ?? null, hw_type: item.hw_type ?? '',
    subsystem: item.subsystem ?? '', ui_path: display.displayOf(keysOf(item)).ui_path ?? null,
  };
}

async function rows(query: Sql): Promise<Row[]> {
  const found = await getDataSource().query(query.sql, query.params);
  return Array.isArray(found) ? found : [];
}

function instant(value: number | undefined, field: string): Date | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  const at = new Date(Number(value));
  if (!Number.isFinite(at.getTime())) {
    throw new XormonException(`${field} is not a valid time`, HttpStatus.BAD_REQUEST);
  }
  return at;
}

function iso(value: unknown): string | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const at = value instanceof Date ? value : new Date(String(value));
  return Number.isFinite(at.getTime()) ? at.toISOString() : null;
}

function numberOf(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}
