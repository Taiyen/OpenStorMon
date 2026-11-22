import { Injectable } from '@nestjs/common';
import { In, IsNull, LessThanOrEqual, MoreThanOrEqual, Not } from 'typeorm';
import { ITEM_STATUS } from '@const/aclResponse.constants';
import type { Item } from '@dto/architecture.dto';
import { getDataSource } from '../../../config/dataSource';
import { HealthStatus, Status, StatusType } from '../../../entity/healthStatus.entity';
import { HealthStatusHistory } from '../../../entity/healthStatusHistory.entity';
import { HostCfg } from '../../../entity/hostcfg.entity';
import { HostcfgRelation } from '../../../entity/hostcfgRelation.entity';
import { MicroserviceJobStatus } from '../../../entity/microserviceJobsStatus.entity';
import { ACLCheck } from '../../acl/ACLCheck';
import { isRootSubsystem } from '../../metrics/Definitions';
import { PublicItemResolver } from '../common/public-item.resolver';
import type { PublicCaller } from '../common/public-caller';

export type DataStatusRequest = {
  item_ids?: string[];
  start?: number;
  end?: number;
  problems_only?: boolean;
};

type Stamp = number | null;
export type DataStatusState = { status: string; updated_at: Stamp; reason: string | null };
export type DataStatusEvent = { type: string; status: string; started_at: Stamp; ended_at: Stamp; reason: string | null };
export type DataStatusRuns = {
  kept: number;
  kept_since: Stamp;
  last_at: Stamp;
  last_status: string | null;
  last_success_at: Stamp;
  failed_since_success: number;
};
export type DataStatusRow = {
  asked_item_ids: string[];
  connection: {
    hostcfg_id: string; label: string; hw_type: string; hw_type_label: string | null; enabled: boolean;
    ignored: boolean; ignore_reason: string | null;
  } | null;
  // with no connection: the object, or its device, whose own connection and data rows answer; null when NG keeps none
  recorded_for: { item_id: string; label: string } | null;
  devices: { item_id: string; label: string }[];
  state: { connection: DataStatusState | null; data: DataStatusState | null };
  last_success_at: Stamp;
  runs: DataStatusRuns | null;
  events: DataStatusEvent[];
  events_total: number;
};

const ADMIN_GROUP = 1;
const EVENTS_KEPT = 50;
const EVENTS_READ = 2000;
const RUNS_READ = 5000;
const DEVICES_NAMED = 3;
const KINDS = [StatusType.CONNECTION, StatusType.DATA];
const PROBLEM = new Set<string>([Status.ERROR, Status.WARNING]);
const FAILED_RUN = new Set(['error', 'unauthorized']);
// never the connection's configuration (data holds its credentials)
// data is selected only because HostCfg's load subscriber needs it; nothing from it is ever returned
const HOSTCFG_SELECT = {
  hostcfg_id: true, label: true, hw_type: true, disabled: true, data_updated_at: true, data: true,
  ignore_health_status: true, ignore_health_status_reason: true,
  hw_type_entity: { hw_type: true, label: true },
};

type Connection = HostCfg;
type RelatedItem = { item_id: string; label: string; hw_type: string; subsystem: string };

/** NG's own record of whether it collects an object: its connection, that connection's state rows, its outages and its runs. */
@Injectable()
export class DataStatusPublicService {
  constructor(private readonly itemResolver: PublicItemResolver) {}

  async read(caller: PublicCaller, body: DataStatusRequest = {}): Promise<DataStatusRow[]> {
    const end = typeof body.end === 'number' ? body.end : Date.now();
    const start = typeof body.start === 'number' ? Math.min(body.start, end) : end;
    const ids = Array.from(new Set((body.item_ids ?? []).map(String)));
    if (ids.length) {
      const rows = await this.ofItems(caller, ids);
      const own = rows.flatMap((row) => (row.hostcfg ? [] : row.own.map((one) => one.item_id)));
      const facts = await this.factsOf(rows.map((row) => row.hostcfg).filter((one): one is Connection => !!one), start, end, own);
      const out = rows.map((row) => toRow(row, facts));
      return body.problems_only ? out.filter(hasProblem) : out;
    }
    const hostcfgs = await getDataSource().getRepository(HostCfg).find({
      select: HOSTCFG_SELECT, relations: { hw_type_entity: true }, where: { disabled: false }, order: { label: 'ASC' },
    });
    const facts = await this.factsOf(hostcfgs, start, end);
    // the problems are found first, so only their connections are checked against the caller's access
    const wanted = body.problems_only
      ? hostcfgs.filter((hostcfg) => hasProblem(toRow({ asked: [], hostcfg, devices: [], own: [] }, facts)))
      : hostcfgs;
    return (await this.visibleOf(caller, wanted)).map((row) => toRow(row, facts));
  }

  // every asked id must be visible; an object is collected by its own connection, else by its parents'
  private async ofItems(caller: PublicCaller, ids: string[]): Promise<Asked[]> {
    const items = await this.itemResolver.requireVisibleByIds(caller, ids);
    const lineage = new Map<string, string[]>(items.map((item) => [item.item_id, lineageOf(item)]));
    const all = Array.from(new Set([...lineage.values()].flat()));
    const relations = await getDataSource().getRepository(HostcfgRelation).find({
      select: { hostcfg_id: true, item_id: true },
      where: { item_id: In(all) },
    });
    const hostcfgIds = Array.from(new Set(relations.map((one) => one.hostcfg_id)));
    const hostcfgs = hostcfgIds.length ? await getDataSource().getRepository(HostCfg).find({
      select: HOSTCFG_SELECT, relations: { hw_type_entity: true }, where: { hostcfg_id: In(hostcfgIds) },
    }) : [];
    const byId = new Map(hostcfgs.map((one): [string, Connection] => [one.hostcfg_id, one]));
    const collectorsOf = (itemId: string) => relations.filter((one) => one.item_id === itemId && byId.has(one.hostcfg_id))
      .map((one) => byId.get(one.hostcfg_id));

    const grouped = new Map<string, Asked>();
    for (const item of items) {
      const own = lineage.get(item.item_id).map(collectorsOf).find((found) => found.length) ?? [];
      // an enabled connection answers for the object before a switched-off one
      const hostcfg = own.find((one) => !one.disabled) ?? own[0] ?? null;
      const key = hostcfg ? hostcfg.hostcfg_id : `item:${item.item_id}`;
      const device = rootOf(item);
      // without a connection NG may still keep the object's own rows (OS agents), under it or its device
      const mine = hostcfg ? [] : [{ item_id: item.item_id, label: item.label }, device]
        .filter((one, at, all) => all.findIndex((other) => other.item_id === one.item_id) === at);
      const held = grouped.get(key) ?? { asked: [], hostcfg, devices: [], own: mine };
      held.asked.push(item.item_id);
      if (!held.devices.some((one) => one.item_id === device.item_id)) {
        held.devices.push(device);
      }
      grouped.set(key, held);
    }
    return [...grouped.values()];
  }

  // the connections the caller may see: by a visible object, or by its platform when it has none
  private async visibleOf(caller: PublicCaller, hostcfgs: Connection[]): Promise<Asked[]> {
    if (!hostcfgs.length) {
      return [];
    }
    const relations = await getDataSource().getRepository(HostcfgRelation).find({
      select: { hostcfg_id: true, item_id: true, _item: { item_id: true, label: true, hw_type: true, subsystem: true } },
      relations: { _item: true },
      where: { hostcfg_id: In(hostcfgs.map((one) => one.hostcfg_id)) },
    });
    const itemsOf = new Map<string, RelatedItem[]>();
    for (const relation of relations) {
      if (relation._item) {
        itemsOf.set(relation.hostcfg_id, [...(itemsOf.get(relation.hostcfg_id) ?? []), relation._item as RelatedItem]);
      }
    }
    const admin = caller.group_ids.includes(ADMIN_GROUP);
    const itemIds = Array.from(new Set([...itemsOf.values()].flat().map((item) => item.item_id)));
    const visible = new Set(admin ? itemIds : itemIds.length ? await ACLCheck.filterItems(caller.group_ids, itemIds) : []);
    const out: Asked[] = [];
    for (const hostcfg of hostcfgs) {
      const own = itemsOf.get(hostcfg.hostcfg_id) ?? [];
      const seen = own.filter((item) => visible.has(item.item_id));
      if (!admin && !seen.length) {
        if (own.length || await ACLCheck.getHwTypeStatus(caller.group_ids, hostcfg.hw_type, true) !== ITEM_STATUS.granted) {
          continue;
        }
      }
      const devices = seen.filter((item) => isRootSubsystem(item.hw_type, item.subsystem))
        .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }))
        .slice(0, DEVICES_NAMED)
        .map((item) => ({ item_id: item.item_id, label: item.label }));
      out.push({ asked: [], hostcfg, devices, own: [] });
    }
    return out;
  }

  private async factsOf(hostcfgs: Connection[], start: number, end: number, own: string[] = []): Promise<Facts> {
    const facts: Facts = { states: new Map(), events: new Map(), runs: new Map(), recorded: new Set() };
    const ids = Array.from(new Set([...hostcfgs.map((one) => one.hostcfg_id), ...own]));
    if (!ids.length) {
      return facts;
    }
    const dataSource = getDataSource();
    // NG writes a connection's own connection and data rows under its hostcfg id, an OS agent's under its object
    const base = { item_id: In(ids), type: In(KINDS), silent: false, status: Not(Status.OK), createdAt: LessThanOrEqual(new Date(end)) };
    const [states, events, runs] = await Promise.all([
      dataSource.getRepository(HealthStatus).find({ where: { item_id: In(ids), type: In(KINDS) } }),
      // an outage still open, or one that ended inside the window, however long before it began
      dataSource.getRepository(HealthStatusHistory).find({
        where: [{ ...base, endedAt: IsNull() }, { ...base, endedAt: MoreThanOrEqual(new Date(start)) }],
        order: { createdAt: 'DESC' },
        take: EVENTS_READ,
      }),
      // with take and a relation TypeORM pages by the whole primary key, so all of it is selected
      hostcfgs.length ? dataSource.getRepository(MicroserviceJobStatus).find({
        select: { microservice: true, job: true, identification: true, pid: true, status: true, start: true, end: true, _microservice: { microservice: true, hw_type: true } },
        relations: { _microservice: true },
        where: { identification: In(hostcfgs.flatMap((one) => [one.hostcfg_id, one.label])) },
        order: { start: 'DESC' },
        take: RUNS_READ,
      }) : Promise.resolve([] as MicroserviceJobStatus[]),
    ]);
    for (const row of states) {
      const held = facts.states.get(row.item_id) ?? {};
      held[row.type] = { status: String(row.status), updated_at: msOf(row.updatedAt), reason: textOf(row.data) };
      facts.states.set(row.item_id, held);
    }
    for (const row of events) {
      facts.events.set(row.item_id, [...(facts.events.get(row.item_id) ?? []), {
        type: String(row.type), status: String(row.status), started_at: msOf(row.createdAt), ended_at: msOf(row.endedAt),
        reason: textOf(row.reason),
      }]);
    }
    for (const hostcfg of hostcfgs) {
      // a run names its connection by id, or by label on a collector of the connection's platform
      const own = runs.filter((run) => run.identification === hostcfg.hostcfg_id || (run.identification === hostcfg.label
        && (run.microservice === hostcfg.hw_type || run._microservice?.hw_type === hostcfg.hw_type)));
      if (own.length) {
        facts.runs.set(hostcfg.hostcfg_id, runsOf(own));
      }
    }
    // a problem NG recorded for the object at any time shows NG watches it, though none falls in the window
    const unseen = own.filter((id) => !facts.states.has(id) && !facts.events.has(id));
    const history = dataSource.getRepository(HealthStatusHistory);
    const ever = await Promise.all(unseen.map((id) => history.exists({ where: { item_id: id, type: In(KINDS) } })));
    for (const id of own) {
      if (facts.states.has(id) || facts.events.has(id) || ever[unseen.indexOf(id)]) {
        facts.recorded.add(id);
      }
    }
    return facts;
  }
}

type Named = { item_id: string; label: string };
type Asked = { asked: string[]; hostcfg: Connection | null; devices: Named[]; own: Named[] };
type Facts = {
  states: Map<string, Partial<Record<string, DataStatusState>>>;
  events: Map<string, DataStatusEvent[]>;
  runs: Map<string, DataStatusRuns>;
  recorded: Set<string>;
};

function toRow(row: Asked, facts: Facts): DataStatusRow {
  const hostcfg = row.hostcfg;
  if (!hostcfg) {
    // the object's own rows answer before its device's, rows of the window before older ones
    const own = row.own.find((one) => facts.states.has(one.item_id) || facts.events.has(one.item_id))
      ?? row.own.find((one) => facts.recorded.has(one.item_id)) ?? null;
    const states = (own && facts.states.get(own.item_id)) ?? {};
    const events = (own && facts.events.get(own.item_id)) ?? [];
    return {
      asked_item_ids: row.asked, connection: null, recorded_for: own, devices: row.devices,
      state: { connection: states[StatusType.CONNECTION] ?? null, data: states[StatusType.DATA] ?? null },
      last_success_at: null, runs: null, events: events.slice(0, EVENTS_KEPT), events_total: events.length,
    };
  }
  const states = facts.states.get(hostcfg.hostcfg_id) ?? {};
  const events = facts.events.get(hostcfg.hostcfg_id) ?? [];
  return {
    asked_item_ids: row.asked,
    connection: {
      hostcfg_id: hostcfg.hostcfg_id, label: hostcfg.label, hw_type: hostcfg.hw_type,
      hw_type_label: hostcfg.hw_type_entity?.label ?? null, enabled: !hostcfg.disabled,
      ignored: !!hostcfg.ignore_health_status, ignore_reason: textOf(hostcfg.ignore_health_status_reason),
    },
    recorded_for: null,
    devices: row.devices,
    state: { connection: states[StatusType.CONNECTION] ?? null, data: states[StatusType.DATA] ?? null },
    last_success_at: msOf(hostcfg.data_updated_at),
    runs: facts.runs.get(hostcfg.hostcfg_id) ?? null,
    events: events.slice(0, EVENTS_KEPT),
    events_total: events.length,
  };
}

// neither a switched-off connection nor one the admin set NG to ignore is a problem, as on NG's status page
function hasProblem(row: DataStatusRow): boolean {
  if (row.connection ? !row.connection.enabled || row.connection.ignored : !row.recorded_for) {
    return false;
  }
  return row.events_total > 0 || [row.state.connection, row.state.data].some((one) => one && PROBLEM.has(one.status));
}

function runsOf(runs: MicroserviceJobStatus[]): DataStatusRuns {
  const timed = runs.map((run) => ({ status: String(run.status), at: msOf(run.end ?? run.start), from: msOf(run.start) }))
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  const success = timed.find((run) => run.status === 'successful');
  const after = success ? timed.filter((run) => (run.at ?? 0) > (success.at ?? 0)) : timed;
  const starts = timed.map((run) => run.from).filter((one): one is number => one !== null);
  return {
    kept: timed.length,
    kept_since: starts.length ? Math.min(...starts) : null,
    last_at: timed[0]?.at ?? null,
    last_status: timed[0]?.status ?? null,
    last_success_at: success?.at ?? null,
    failed_since_success: after.filter((run) => FAILED_RUN.has(run.status)).length,
  };
}

function lineageOf(item: Item): string[] {
  const parents = (item.parents ?? []).map((parent) => parent.item_id).filter(Boolean);
  const root = item.root_parent?.item_id;
  return Array.from(new Set([item.item_id, ...(root ? [root] : []), ...parents]));
}

function rootOf(item: Item): { item_id: string; label: string } {
  const root = item.root_parent;
  return root?.item_id ? { item_id: root.item_id, label: root.label } : { item_id: item.item_id, label: item.label };
}

// job runs keep seconds, NG's own rows milliseconds
function msOf(value: Date | string | number | null | undefined): Stamp {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? (value < 1e11 ? value * 1000 : value) : null;
  }
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function textOf(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const text = String(value).split('\n').map((line) => line.trim()).filter(Boolean).join('; ');
  return text || null;
}
