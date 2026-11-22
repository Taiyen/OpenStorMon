import { HttpStatus, Injectable } from '@nestjs/common';
import { createHash } from 'crypto';
import { In } from 'typeorm';
import type { FindOptionsWhere } from 'typeorm';
import { getDataSource } from '../../../config/dataSource';
import { HwType } from '../../../entity/hwType.entity';
import { ObjectItem } from '../../../entity/objectItem.entity';
import { XormonException } from '../../../exception/xormon.exception';
import { ACLCheck } from '../../acl/ACLCheck';
import { ConfigurationDetection, PropertyArchitecture } from '../../configuration/ConfigurationDetection';
import {
  OS_AGENT_KIND, OS_AGENT_PROPERTIES, trackedDefinition, trackedPropertyLabel, trackedValueText,
} from '../../configuration/configurationChanges.service';
import { Settings } from '../../configuration/Settings';
import { getParentPerItem } from '../../metrics/Definitions';
import { PublicObjectDisplay } from '../architecture/object-display.public';
import type { PublicCaller } from '../common/public-caller';
import { PublicItemResolver } from '../common/public-item.resolver';
import {
  ChangeEventKind, ChangeView, CHANGE_EVENT_KINDS, CHANGES_DEFAULT_LIMIT, ITEM_CREATED, ITEM_DELETED,
  PublicChangeObjectFields, PublicConfigurationChangeEvent, PublicConfigurationChangeObject,
  PublicConfigurationChangesData, PublicConfigurationChangesHistory, PublicConfigurationChangesRequest, PublicTrackedKind,
} from './configuration-changes.public.dto';
import {
  AgentMappingRow, ChangeEventRow, ChangeFilter, ChangeGroupRow, ChangeSql, ClockRow, EventKey, runSql,
} from './configuration-changes.query';

const RETENTION_SETTING = 'GLOB_CONF_CHANGES_RETENTION';
const DAY_MS = 86_400_000;
const NOT_VISIBLE = 'Item not visible';

type ScopeItem = { item_id: string; hw_type: string; subsystem: string };

type Cursor = { q: string; as_of: string; event?: EventKey; object?: { at: string; item_id: string } };

type Attributed = { item_id: string; via_os_agent: boolean };

type ObjectSummary = {
  item_id: string;
  events: number;
  property_changes: number;
  created_events: number;
  deleted_events: number;
  properties: Map<string, { n: number; via: boolean }>;
  first_at: string;
  last_at: string;
};

function kindOf(propertyName: string): ChangeEventKind {
  return propertyName === ITEM_CREATED ? 'item_created' : propertyName === ITEM_DELETED ? 'item_deleted' : 'property_changed';
}

function isoMs(ms: number): string {
  return new Date(ms).toISOString();
}

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

function decode<T>(text: string): T | null {
  try {
    return JSON.parse(Buffer.from(text, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

function sortedUnique(values: string[] | undefined): string[] | undefined {
  return values ? Array.from(new Set(values.map(String))).sort() : undefined;
}

@Injectable()
export class ConfigurationChangesPublicService {
  private architecture: PropertyArchitecture | null = null;

  constructor(private readonly itemResolver: PublicItemResolver) {}

  async query(caller: PublicCaller, body: PublicConfigurationChangesRequest): Promise<PublicConfigurationChangesData> {
    if (!(body.end > body.start)) {
      throw new XormonException('end must be after start; the window is [start, end) in epoch milliseconds', HttpStatus.BAD_REQUEST);
    }
    const view: ChangeView = body.view ?? 'objects';
    const properties = sortedUnique(body.properties)?.filter((key) => key !== ITEM_CREATED && key !== ITEM_DELETED);
    const kinds = this.kindsOf(body, properties);
    const limit = body.limit ?? CHANGES_DEFAULT_LIMIT;
    const fingerprint = this.fingerprint(body, view, properties, kinds);
    const cursor = body.cursor ? this.readCursor(body.cursor, fingerprint) : null;

    const scope = await this.scopeItems(caller, body);
    const own = scope.map((item) => item.item_id);
    const agentOf = await this.agentsOf(own);
    const clock = (await runSql<ClockRow>(ChangeSql.clock()))[0] ?? { records_begin_at: null, as_of: new Date().toISOString() };
    const asOf = cursor?.as_of ?? clock.as_of;

    const filter: ChangeFilter = {
      own, agents: Array.from(agentOf.keys()), agentProperties: OS_AGENT_PROPERTIES,
      start: isoMs(body.start), end: isoMs(body.end), asOf, properties, kinds,
    };
    const history = await this.history(caller, body, scope, agentOf.size > 0, properties, clock.records_begin_at);
    const answer = (items: PublicConfigurationChangesData['items'], totals: { events: number; objects: number }, next: Cursor | null): PublicConfigurationChangesData => ({
      view,
      window: { start: isoMs(body.start), end: isoMs(body.end), start_ms: body.start, end_ms: body.end, bounds: '[start, end)' },
      as_of: asOf,
      items,
      scope_objects: scope.length,
      totals,
      has_more: next !== null,
      next_cursor: next ? encode(next) : null,
      history,
    });

    if (own.length === 0) {
      return answer([], { events: 0, objects: 0 }, null);
    }
    const summaries = this.summarize(await runSql<ChangeGroupRow>(ChangeSql.groups(filter)), agentOf);
    const totals = { events: summaries.reduce((sum, one) => sum + one.events, 0), objects: summaries.length };

    if (view === 'objects') {
      const after = cursor?.object;
      const ordered = summaries
        .sort((a, b) => (a.last_at === b.last_at ? (a.item_id < b.item_id ? 1 : -1) : a.last_at < b.last_at ? 1 : -1))
        .filter((one) => !after || one.last_at < after.at || (one.last_at === after.at && one.item_id < after.item_id));
      const page = ordered.slice(0, limit);
      const shown = await this.shownObjects(page.map((one) => one.item_id));
      const items = page.map((one) => this.objectRow(one, shown.get(one.item_id)));
      const last = page[page.length - 1];
      const next = ordered.length > limit && last ? { q: fingerprint, as_of: asOf, object: { at: last.last_at, item_id: last.item_id } } : null;
      return answer(items, totals, next);
    }

    const rows = await runSql<ChangeEventRow>(ChangeSql.events(filter, cursor?.event ?? null, limit + 1));
    const page = rows.slice(0, limit);
    const shown = await this.shownObjects(Array.from(new Set(page.map((row) => this.attribute(row.item_id, agentOf).item_id))));
    const items = page.map((row) => this.eventRow(row, agentOf, shown));
    const last = page[page.length - 1];
    const next = rows.length > limit && last
      ? { q: fingerprint, as_of: asOf, event: { at: last.detected_at, item_id: last.item_id, property: last.property_name } }
      : null;
    return answer(items, totals, next);
  }

  private kindsOf(body: PublicConfigurationChangesRequest, properties?: string[]): ChangeEventKind[] {
    if (body.event_kinds?.length) {
      const kinds = CHANGE_EVENT_KINDS.filter((kind) => body.event_kinds.includes(kind));
      if (properties && !kinds.includes('property_changed')) {
        throw new XormonException('properties narrow property changes only, and event_kinds leaves them out', HttpStatus.BAD_REQUEST);
      }
      return kinds;
    }
    // a change of one property is never the object being created or deleted
    return properties ? ['property_changed'] : [...CHANGE_EVENT_KINDS];
  }

  private fingerprint(body: PublicConfigurationChangesRequest, view: ChangeView, properties: string[] | undefined, kinds: ChangeEventKind[]): string {
    const asked = {
      item_ids: sortedUnique(body.item_ids), subject: body.subject ?? null, all: !!body.all, start: body.start, end: body.end,
      properties: properties ?? null, kinds, view,
    };
    return createHash('sha256').update(JSON.stringify(asked)).digest('base64url').slice(0, 16);
  }

  private readCursor(text: string, fingerprint: string): Cursor {
    const cursor = decode<Cursor>(text);
    if (!cursor || typeof cursor.as_of !== 'string' || cursor.q !== fingerprint) {
      throw new XormonException('cursor does not belong to this query; send the same query the cursor came with', HttpStatus.BAD_REQUEST);
    }
    return cursor;
  }

  // Deleted objects are kept in the scope: their history outlives them, as long as the caller's ACL still grants them.
  private async scopeItems(caller: PublicCaller, body: PublicConfigurationChangesRequest): Promise<ScopeItem[]> {
    const repo = getDataSource().getRepository(ObjectItem);
    if (body.item_ids) {
      const wanted = Array.from(new Set(body.item_ids.map(String)));
      const found = await repo.find({ where: { item_id: In(wanted) }, withDeleted: true });
      const visible = await this.visibleOnly(caller, found);
      // unknown and invisible ids alike, so a foreign id can't be probed for existence
      if (visible.length !== wanted.length) {
        throw new XormonException(NOT_VISIBLE, HttpStatus.FORBIDDEN);
      }
      return visible;
    }
    const where: FindOptionsWhere<ObjectItem> = {};
    if (body.subject) {
      const subject = await this.itemResolver.validateSubject(body.subject);
      if (subject.hw_type) {
        where.hw_type = subject.hw_type;
      } else if (subject.class) {
        const hwTypes = await getDataSource().getRepository(HwType).find({ where: { class: subject.class } });
        where.hw_type = In(hwTypes.map((row) => row.hw_type));
      }
      if (subject.subsystem) {
        where.subsystem = subject.subsystem;
      }
    }
    return this.visibleOnly(caller, await repo.find({ where, withDeleted: true }));
  }

  private async visibleOnly(caller: PublicCaller, items: ObjectItem[]): Promise<ScopeItem[]> {
    if (items.length === 0) {
      return [];
    }
    const allowed = new Set(await ACLCheck.filterItems(caller.group_ids, items.map((item) => item.item_id)));
    return items
      .filter((item) => allowed.has(item.item_id))
      .map((item) => ({ item_id: item.item_id, hw_type: item.hw_type, subsystem: item.subsystem }));
  }

  // An agent mapped to several objects of the scope could belong to any of them, so it is left out.
  private async agentsOf(own: string[]): Promise<Map<string, string>> {
    const agentOf = new Map<string, string>();
    if (own.length === 0) {
      return agentOf;
    }
    const inScope = new Set(own);
    const shared = new Set<string>();
    for (const row of await runSql<AgentMappingRow>(ChangeSql.agentMappings(own))) {
      if (inScope.has(row.agent_id)) {
        continue;
      }
      if (agentOf.has(row.agent_id) && agentOf.get(row.agent_id) !== row.item_id) {
        shared.add(row.agent_id);
      }
      agentOf.set(row.agent_id, row.item_id);
    }
    shared.forEach((agent) => agentOf.delete(agent));
    return agentOf;
  }

  private attribute(itemId: string, agentOf: Map<string, string>): Attributed {
    const owner = agentOf.get(itemId);
    return owner ? { item_id: owner, via_os_agent: true } : { item_id: itemId, via_os_agent: false };
  }

  private summarize(groups: ChangeGroupRow[], agentOf: Map<string, string>): ObjectSummary[] {
    const byItem = new Map<string, ObjectSummary>();
    for (const group of groups) {
      const { item_id, via_os_agent } = this.attribute(group.item_id, agentOf);
      let one = byItem.get(item_id);
      if (!one) {
        one = { item_id, events: 0, property_changes: 0, created_events: 0, deleted_events: 0, properties: new Map(), first_at: group.first_at, last_at: group.last_at };
        byItem.set(item_id, one);
      }
      const n = Number(group.n);
      one.events += n;
      one.first_at = group.first_at < one.first_at ? group.first_at : one.first_at;
      one.last_at = group.last_at > one.last_at ? group.last_at : one.last_at;
      const kind = kindOf(group.property_name);
      if (kind === 'item_created') {
        one.created_events += n;
      } else if (kind === 'item_deleted') {
        one.deleted_events += n;
      } else {
        one.property_changes += n;
        const held = one.properties.get(group.property_name) ?? { n: 0, via: via_os_agent };
        one.properties.set(group.property_name, { n: held.n + n, via: held.via && via_os_agent });
      }
    }
    return Array.from(byItem.values());
  }

  private async shownObjects(ids: string[]): Promise<Map<string, PublicChangeObjectFields>> {
    const shown = new Map<string, PublicChangeObjectFields>();
    if (ids.length === 0) {
      return shown;
    }
    const rows = await getDataSource().getRepository(ObjectItem).find({
      where: { item_id: In(ids) },
      relations: { parents: { _parent: true }, hw_type_entity: true },
      withDeleted: true,
    });
    const rootOf = getParentPerItem(rows);
    const display = await PublicObjectDisplay.for(rows);
    for (const row of rows) {
      const deleted = !!row.deletedAt;
      const names = display.displayOf({ item_id: row.item_id, hw_type: row.hw_type, subsystem: row.subsystem, class: row.hw_type_entity?.class ?? null });
      shown.set(row.item_id, {
        item_id: row.item_id,
        label: row.label ?? null,
        root_parent: rootOf[row.item_id]?.label ?? null,
        class: names.class,
        hw_type: row.hw_type,
        subsystem: row.subsystem,
        class_label: names.class_label,
        hw_type_label: names.hw_type_label,
        subsystem_label: names.subsystem_label,
        ui_path: deleted ? null : names.ui_path,
        deleted,
      });
    }
    return shown;
  }

  private objectFields(itemId: string, shown: PublicChangeObjectFields | undefined): PublicChangeObjectFields {
    // the object's own row may be gone, so the change is said without a name
    return shown ?? {
      item_id: itemId, label: null, root_parent: null, class: null, hw_type: null, subsystem: null, class_label: null,
      hw_type_label: null, subsystem_label: null, ui_path: null, deleted: true,
    };
  }

  private labelsKind(fields: PublicChangeObjectFields, viaAgent: boolean): { hw_type: string; subsystem: string } {
    return viaAgent ? OS_AGENT_KIND : { hw_type: fields.hw_type ?? '', subsystem: fields.subsystem ?? '' };
  }

  private objectRow(one: ObjectSummary, shown: PublicChangeObjectFields | undefined): PublicConfigurationChangeObject {
    const fields = this.objectFields(one.item_id, shown);
    const architecture = this.propertyArchitecture();
    const properties = Array.from(one.properties.entries())
      .map(([property, held]) => {
        const kind = this.labelsKind(fields, held.via);
        return { property, property_label: trackedPropertyLabel(architecture, kind.hw_type, kind.subsystem, property), changes: held.n };
      })
      .sort((a, b) => b.changes - a.changes || (a.property < b.property ? -1 : 1));
    return {
      ...fields,
      events: one.events,
      property_changes: one.property_changes,
      created_events: one.created_events,
      deleted_events: one.deleted_events,
      properties,
      first_detected_at: one.first_at,
      last_detected_at: one.last_at,
    };
  }

  private eventRow(row: ChangeEventRow, agentOf: Map<string, string>, shown: Map<string, PublicChangeObjectFields>): PublicConfigurationChangeEvent {
    const owner = this.attribute(row.item_id, agentOf);
    const fields = this.objectFields(owner.item_id, shown.get(owner.item_id));
    const event_kind = kindOf(row.property_name);
    const base = { ...fields, event_id: encode([row.item_id, row.property_name, row.detected_at]), event_kind, detected_at: row.detected_at, via_os_agent: owner.via_os_agent };
    if (event_kind !== 'property_changed') {
      return { ...base, property: null, property_label: null, unit: null, old_value: null, new_value: null, old_display: null, new_display: null };
    }
    const architecture = this.propertyArchitecture();
    const kind = this.labelsKind(fields, owner.via_os_agent);
    const text = (value: string | null) => (value === null ? null : trackedValueText(architecture, kind.hw_type, kind.subsystem, row.property_name, value));
    return {
      ...base,
      property: row.property_name,
      property_label: trackedPropertyLabel(architecture, kind.hw_type, kind.subsystem, row.property_name),
      unit: trackedDefinition(architecture, kind.hw_type, kind.subsystem, row.property_name)?.unit ?? null,
      old_value: row.old_value,
      new_value: row.new_value,
      old_display: text(row.old_value),
      new_display: text(row.new_value),
    };
  }

  private async history(caller: PublicCaller, body: PublicConfigurationChangesRequest, scope: ScopeItem[], withAgents: boolean,
    properties: string[] | undefined, recordsBeginAt: string | null): Promise<PublicConfigurationChangesHistory> {
    const settings = await Settings.get({ keys: [RETENTION_SETTING] });
    const days = Number(settings?.[RETENTION_SETTING]);
    // the cleanup task skips a value below one day, so nothing is set to be removed then
    const retentionDays = Number.isFinite(days) && days >= 1 ? days : null;
    const keptFrom = retentionDays ? isoMs(Date.now() - retentionDays * DAY_MS) : null;
    const gaps: PublicConfigurationChangesHistory['gaps'] = [];
    if (recordsBeginAt === null || body.start < Date.parse(recordsBeginAt)) {
      gaps.push('before_records_begin');
    }
    if (keptFrom && body.start < Date.parse(keptFrom)) {
      gaps.push('past_retention');
    }

    const architecture = this.propertyArchitecture();
    const tracked: PublicTrackedKind[] = [];
    const untracked: { hw_type: string; subsystem: string }[] = [];
    const seen = new Set<string>();
    for (const item of scope) {
      const key = `${item.hw_type}/${item.subsystem}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      const definitions = architecture[item.hw_type]?.[item.subsystem];
      if (definitions && Object.keys(definitions).length) {
        tracked.push({
          hw_type: item.hw_type, subsystem: item.subsystem,
          properties: Object.keys(definitions).map((property) => ({ property, property_label: definitions[property]?.label ?? property })),
        });
      } else {
        untracked.push({ hw_type: item.hw_type, subsystem: item.subsystem });
      }
    }
    const trackedKeys = new Set(tracked.flatMap((kind) => kind.properties.map((one) => one.property)));
    const notTracked = (properties ?? []).filter((key) => !trackedKeys.has(key) && !(withAgents && OS_AGENT_PROPERTIES.includes(key)));
    return {
      retention_days: retentionDays,
      kept_from: keptFrom,
      records_begin_at: recordsBeginAt,
      coverage: gaps.length ? 'partial' : 'unknown',
      gaps,
      deleted_objects: ACLCheck.isEverythingGranted(caller.group_ids) ? 'included' : 'not_rated',
      tracked,
      untracked,
      properties_not_tracked: notTracked,
    };
  }

  private propertyArchitecture(): PropertyArchitecture {
    if (!this.architecture) {
      this.architecture = ConfigurationDetection.getProperties();
    }
    return this.architecture;
  }
}
