/** SQL over NG's events table for the public platform events door; every read is bound to the caller's visible items. */

export type EventMatch = {
  // 1-based position of a declared column in NG's events.data array
  index: number;
  values: string[];
};

export type EventSource = {
  type: string;
  itemIds: string[];
  match?: EventMatch[];
};

export type EventFilters = {
  from?: Date;
  to?: Date;
  text?: string;
  before?: Date;
  withMatch?: boolean;
};

export type Sql = { sql: string; params: unknown[] };

export const FACET_VALUES = 50;

class Params {
  readonly values: unknown[] = [];

  add(value: unknown): string {
    this.values.push(value);
    return `$${this.values.length}`;
  }
}

export function likePattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

function position(index: number): number {
  if (!Number.isInteger(index) || index < 1) {
    throw new Error(`event column position ${index} is not a whole number from 1`);
  }
  return index;
}

function sourceWhere(params: Params, source: EventSource, filters: EventFilters): string {
  const parts = [`type = ${params.add(source.type)}`, `item_id = ANY(${params.add(source.itemIds)})`];
  if (filters.from) {
    parts.push(`time >= ${params.add(filters.from)}`);
  }
  if (filters.to) {
    parts.push(`time <= ${params.add(filters.to)}`);
  }
  if (filters.before) {
    parts.push(`time < ${params.add(filters.before)}`);
  }
  if (filters.withMatch && source.match?.length) {
    const any = source.match.map((one) => `data[${position(one.index)}] = ANY(${params.add(one.values)})`);
    parts.push(`(${any.join(' OR ')})`);
  }
  if (filters.text) {
    parts.push(`EXISTS (SELECT 1 FROM unnest(data) AS field(value) WHERE field.value ILIKE ${params.add(likePattern(filters.text))} ESCAPE '\\')`);
  }
  return `(${parts.join(' AND ')})`;
}

function anySource(params: Params, sources: EventSource[], filters: EventFilters): string {
  return sources.map((source) => sourceWhere(params, source, filters)).join(' OR ');
}

/** Everything NG keeps per table for these objects, whatever the window: how many, the oldest and the newest. */
export function keptSql(sources: EventSource[]): Sql {
  const params = new Params();
  const where = anySource(params, sources, {});
  return {
    sql: `SELECT type, COUNT(*)::int AS count, MIN(time) AS first, MAX(time) AS last FROM events WHERE ${where} GROUP BY type`,
    params: params.values,
  };
}

export function matchedSql(sources: EventSource[], filters: EventFilters): Sql {
  const params = new Params();
  const where = anySource(params, sources, { ...filters, withMatch: true });
  return { sql: `SELECT type, COUNT(*)::int AS count FROM events WHERE ${where} GROUP BY type`, params: params.values };
}

/** The newest event matching the filters that is older than the window. */
export function lastBeforeSql(sources: EventSource[], filters: EventFilters, before: Date): Sql {
  const params = new Params();
  const where = anySource(params, sources, { text: filters.text, before, withMatch: true });
  return { sql: `SELECT type, MAX(time) AS at FROM events WHERE ${where} GROUP BY type`, params: params.values };
}

/** The values one declared column holds over everything NG keeps for these objects, most frequent first. */
export function facetSql(source: EventSource, index: number): Sql {
  const params = new Params();
  const where = sourceWhere(params, { type: source.type, itemIds: source.itemIds }, {});
  return {
    sql: `SELECT data[${position(index)}] AS value, COUNT(*)::int AS count FROM events WHERE ${where} `
      + `GROUP BY 1 ORDER BY 2 DESC, 1 ASC LIMIT ${FACET_VALUES + 1}`,
    params: params.values,
  };
}

export function pageSql(sources: EventSource[], filters: EventFilters, order: 'newest_first' | 'oldest_first',
  offset: number, limit: number): Sql {
  const params = new Params();
  const where = anySource(params, sources, { ...filters, withMatch: true });
  const direction = order === 'oldest_first' ? 'ASC' : 'DESC';
  return {
    sql: `SELECT event_id, item_id, type, time, data FROM events WHERE ${where} `
      + `ORDER BY time ${direction}, event_id ${direction} LIMIT ${params.add(limit)} OFFSET ${params.add(offset)}`,
    params: params.values,
  };
}

/** The kinds that have objects now, with their class, so only kinds declaring an event table are read. */
export function kindsInUseSql(): Sql {
  return {
    sql: 'SELECT DISTINCT o.hw_type, o.subsystem, h.class FROM object_items o JOIN hw_types h ON h.hw_type = o.hw_type '
      + 'WHERE o.deleted_at IS NULL',
    params: [],
  };
}
