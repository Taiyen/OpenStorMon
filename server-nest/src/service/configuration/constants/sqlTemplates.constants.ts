/**
 * Allowed SQL command patterns for task queue validation
 */
export const ALLOWED_SQL_PATTERNS = {
  REMOVE_CONTINUOUS_AGGREGATE_POLICY: /^SELECT\s+remove_continuous_aggregate_policy\s*\(\s*'metrics\.metrics_\w+_\w+_1h'\s*,\s*if_exists\s*=>\s*true\s*\)\s*;?$/,
  ADD_CONTINUOUS_AGGREGATE_POLICY: /^SELECT\s+add_continuous_aggregate_policy\s*\(\s*'metrics\.metrics_\w+_\w+_1h'\s*,[\s\S]*?start_offset\s*=>\s*NULL[\s\S]*?end_offset\s*=>\s*INTERVAL\s*'\d+\s+hours'[\s\S]*?schedule_interval\s*=>\s*INTERVAL\s*'1\s+hour'[\s\S]*?\)\s*;?$/,
  REFRESH_CONTINUOUS_AGGREGATE: /^CALL\s+refresh_continuous_aggregate\s*\(\s*'metrics\.metrics_\w+_\w+_(5m|20m|1h)'\s*,\s*'[\d\-:T\sZ.]+'\s*,\s*'[\d\-:T\sZ.]+'\s*\)\s*;?$/
} as const;

/**
 * Allowed view name pattern for continuous aggregates
 */
export const ALLOWED_VIEW_NAME_PATTERN = /^metrics\.metrics_\w+_\w+_1h$/;

/**
 * Validate if view name is allowed
 */
export function isValidViewName(viewName: string): boolean {
  return ALLOWED_VIEW_NAME_PATTERN.test(viewName);
}

/**
 * Validate if SQL command matches allowed patterns
 */
export function isValidSqlCommand(sql: string): boolean {
  return Object.values(ALLOWED_SQL_PATTERNS).some(pattern => pattern.test(sql));
}

