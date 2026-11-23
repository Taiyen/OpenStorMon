import { getDataSource } from '../../../config/dataSource';
import { ChangeEventKind, ITEM_CREATED, ITEM_DELETED } from './configuration-changes.public.dto';

export type ChangeFilter = {
  own: string[];
  /** OS agents mapped to objects of the scope; only their OS_AGENT_PROPERTIES rows are read. */
  agents: string[];
  agentProperties: string[];
  start: string;
  end: string;
  asOf: string;
  properties?: string[];
  kinds: ChangeEventKind[];
};

export type EventKey = { at: string; item_id: string; property: string };

export type ChangeGroupRow = { item_id: string; property_name: string; n: number; first_at: string; last_at: string };
export type ChangeEventRow = { item_id: string; property_name: string; old_value: string | null; new_value: string | null; detected_at: string };
export type AgentMappingRow = { item_id: string; agent_id: string };
export type ClockRow = { records_begin_at: string | null; as_of: string };

export type SqlQuery = { sql: string; params: unknown[] };

const TABLE = 'public.item_property_changes';
// Microseconds, as the database keeps them; the key of a row is only unique at that precision.
const ISO_US = `'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'`;

function isoOf(column: string): string {
  return `to_char(${column} AT TIME ZONE 'UTC', ${ISO_US})`;
}

class Params {
  readonly values: unknown[] = [];

  add(value: unknown): string {
    this.values.push(value);
    return `$${this.values.length}`;
  }
}

function whereOf(filter: ChangeFilter, params: Params): string {
  const conditions = [
    `ipc."timestamp" >= ${params.add(filter.start)}::timestamptz`,
    `ipc."timestamp" < LEAST(${params.add(filter.end)}::timestamptz, ${params.add(filter.asOf)}::timestamptz)`,
  ];
  const whose = [`ipc.item_id = ANY(${params.add(filter.own)}::varchar[])`];
  if (filter.agents.length) {
    whose.push(`(ipc.item_id = ANY(${params.add(filter.agents)}::varchar[]) AND ipc.property_name = ANY(${params.add(filter.agentProperties)}::varchar[]))`);
  }
  conditions.push(`(${whose.join(' OR ')})`);

  const kinds: string[] = [];
  if (filter.kinds.includes('property_changed')) {
    kinds.push(filter.properties
      ? `ipc.property_name = ANY(${params.add(filter.properties)}::varchar[])`
      : `ipc.property_name <> ALL(${params.add([ITEM_CREATED, ITEM_DELETED])}::varchar[])`);
  }
  if (filter.kinds.includes('item_created')) {
    kinds.push(`ipc.property_name = ${params.add(ITEM_CREATED)}`);
  }
  if (filter.kinds.includes('item_deleted')) {
    kinds.push(`ipc.property_name = ${params.add(ITEM_DELETED)}`);
  }
  conditions.push(`(${kinds.join(' OR ')})`);
  return conditions.join(' AND ');
}

export const ChangeSql = {
  groups(filter: ChangeFilter): SqlQuery {
    const params = new Params();
    const sql = `SELECT ipc.item_id AS item_id, ipc.property_name AS property_name, COUNT(*)::int AS n, `
      + `${isoOf('MIN(ipc."timestamp")')} AS first_at, ${isoOf('MAX(ipc."timestamp")')} AS last_at `
      + `FROM ${TABLE} ipc WHERE ${whereOf(filter, params)} GROUP BY ipc.item_id, ipc.property_name`;
    return { sql, params: params.values };
  },

  events(filter: ChangeFilter, after: EventKey | null, limit: number): SqlQuery {
    const params = new Params();
    let where = whereOf(filter, params);
    if (after) {
      where += ` AND (ipc."timestamp", ipc.item_id, ipc.property_name) < (${params.add(after.at)}::timestamptz, ${params.add(after.item_id)}::varchar, ${params.add(after.property)}::varchar)`;
    }
    const sql = `SELECT ipc.item_id AS item_id, ipc.property_name AS property_name, ipc.old_value AS old_value, `
      + `ipc.new_value AS new_value, ${isoOf('ipc."timestamp"')} AS detected_at FROM ${TABLE} ipc WHERE ${where} `
      + `ORDER BY ipc."timestamp" DESC, ipc.item_id DESC, ipc.property_name DESC LIMIT ${params.add(limit)}`;
    return { sql, params: params.values };
  },

  agentMappings(itemIds: string[]): SqlQuery {
    return { sql: 'SELECT am.item_id AS item_id, am.agent_id AS agent_id FROM public.agent_mappings am WHERE am.item_id = ANY($1::varchar[])', params: [itemIds] };
  },

  clock(): SqlQuery {
    return { sql: `SELECT ${isoOf('MIN(ipc."timestamp")')} AS records_begin_at, ${isoOf('now()')} AS as_of FROM ${TABLE} ipc`, params: [] };
  },
};

export async function runSql<T>(query: SqlQuery): Promise<T[]> {
  return getDataSource().query(query.sql, query.params);
}
