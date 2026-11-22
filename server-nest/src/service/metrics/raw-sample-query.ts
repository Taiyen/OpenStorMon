/** Exact reductions of retained source rows. This module never selects a rollup. */
export type RawSampleOperator = 'min' | 'max' | 'avg' | 'last';
export const RAW_RETENTION_SECONDS = 2 * 24 * 60 * 60;

export function assertRawWindow(start: number, end: number, now = Date.now() / 1000): void {
  if (![start, end].every(Number.isFinite) || start >= end || end > now || start < now - RAW_RETENTION_SECONDS) {
    throw new Error('raw samples require a nonempty past window entirely within the last 48 hours; no rollup fallback');
  }
}

export function rawSampleQuery(table: string, columns: string[], allowedColumns: string[], ids: string[],
  start: number, end: number, op: RawSampleOperator): {sql: string; params: unknown[]} {
  if (!['min', 'max', 'avg', 'last'].includes(op) || !/^metrics\.metrics_[a-z0-9_]+$/.test(table)
      || /_(1m|5m|20m|1h|6h|1d)$/.test(table) || !columns.length || !ids.length
      || columns.some(key => !allowedColumns.includes(key) || ['time', 'item_id'].includes(key))) {
    throw new Error('raw sample source is not a verified physical metric column');
  }
  const quoted = (s: string) => '"' + s.replace(/"/g, '""') + '"';
  const expressions = columns.flatMap((key, index) => {
    const field = quoted(key), nonnull = `FILTER (WHERE ${field} IS NOT NULL)`;
    const value = op === 'last' ? `last(${field}, "time") ${nonnull}` : `${op}(${field})`;
    return [`${value} AS "value_${index}"`, `count(${field}) AS "count_${index}"`,
      `min("time") ${nonnull} AS "first_${index}"`, `max("time") ${nonnull} AS "last_${index}"`];
  });
  return {sql: `SELECT "item_id", ${expressions.join(', ')} FROM ${table.split('.').map(quoted).join('.')}
    WHERE "item_id" = ANY($1) AND "time" >= $2 AND "time" < $3 GROUP BY "item_id"`,
    params: [ids, new Date(start * 1000), new Date(end * 1000)]};
}
