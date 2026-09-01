/**
 * Declares the finest-grained metric bucket a hw_type/technology produces.
 *
 * Used by the metrics layer to:
 *   - decide whether _1m continuous aggregates are created or _5m is built directly from raw data
 *   - redirect UI queries with interval '1m' to '_5m' table for 5-minute technologies
 *
 * Declare per technology in `ITechnologyHwType.granularity` (Classes.ts)
 * or as a class-wide default in `IClassDefinition.defaultGranularity`.
 *
 * Default when nothing is set: ONE_MINUTE.
 */
export enum MetricGranularity {
  ONE_MINUTE = '1m',
  FIVE_MINUTES = '5m',
}
