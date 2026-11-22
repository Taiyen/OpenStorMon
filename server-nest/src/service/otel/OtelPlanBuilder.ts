import { Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import {
  OTEL_GRANULARITY,
  OTEL_GRANULARITY_ORDER,
  OTEL_PERCENT_STYLE,
  OTEL_TIME_COLUMN,
} from '@xormon/common/constants/otel.constants';
import {
  OtelAggregate,
  OtelGranularity,
  OtelPlan,
  OtelPlanColumn,
  OtelPlanTable,
} from '@xormon/common/otel.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { getSchemaOptions } from '@xormon/entity/metrics/CustomSchema';
import { Architecture } from '@xormon/service/architecture/Architecture';
import { IMetric } from '@xormon/service/metrics/Classes';
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { OTEL_INSTRUMENT, OtelNaming } from './OtelNaming';
import { OtelUnits } from './OtelUnits';

const METRICS_SCHEMA = 'metrics';

/** Finest first; slice() from a minGranularity gives the valid set. */
const LADDER = OTEL_GRANULARITY_ORDER as readonly OtelGranularity[];

/** override.minInterval is in minutes. */
const MIN_INTERVAL_TO_GRANULARITY: Record<number, OtelGranularity> = {
  1: OTEL_GRANULARITY['1m'],
  5: OTEL_GRANULARITY['5m'],
  20: OTEL_GRANULARITY['20m'],
  60: OTEL_GRANULARITY['1h'],
  360: OTEL_GRANULARITY['6h'],
  1440: OTEL_GRANULARITY['1d'],
};

/** automaticMax columns only exist from 5m upwards. */
const MAX_COLUMN_FROM = OTEL_GRANULARITY['5m'];

/** `time` on the raw schema, `bucket` on the aggregate views it maps to. */
const KEY_COLUMNS = ['time', 'bucket', 'item_id'];

/** tmpN are reserved spare slots, renamed into real metrics by migrations. */
const isReserved = (column: string) => /^tmp\d+$/.test(column);

/** metrics_linux_server_1 -> metrics_linux_server */
const overflowParent = (table: string): string | undefined => {
  const match = /^(.*)_\d+$/.exec(table);
  return match && getSchemaOptions(match[1]) ? match[1] : undefined;
};

export class OtelPlanBuilder {
  private static readonly logger = new Logger(OtelPlanBuilder.name);

  /**
   * Walks the schema registry to produce the static export plan.
   *
   * Registered schemas cover the raw tables only - the granularity variants are
   * created by TableGenerator as continuous aggregates, so the plan derives them
   * from override.minInterval rather than looking for entities. That is also why
   * the plan describes tables that do not physically exist yet: the exporter
   * checks existence itself.
   */
  static async build(version: string): Promise<OtelPlan> {
    const classByHwType = new Map<string, string>(
      (await Architecture.getHwTypes(false)).map((entry) => [entry.hw_type, entry.class])
    );

    // group overflow siblings under their parent
    const bases = new Map<string, string[]>();
    for (const metadata of getDataSource().entityMetadatas) {
      if (metadata.schema !== METRICS_SCHEMA || !getSchemaOptions(metadata.tableName)) {
        continue;
      }

      const parent = overflowParent(metadata.tableName);
      if (parent) {
        bases.set(parent, [...(bases.get(parent) ?? []), metadata.tableName]);
      } else if (!bases.has(metadata.tableName)) {
        bases.set(metadata.tableName, []);
      }
    }

    const tables: OtelPlanTable[] = [];
    const unmapped: { table: string; columns: string[]; }[] = [];

    for (const [table, overflow] of [...bases.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const base = getSchemaOptions(table);
      const hw_type = base.hw_type;
      const subsystem = base.subsystem;
      const _class = classByHwType.get(hw_type);

      // a schema whose hw_type is not an active class cannot be exported
      if (!_class) {
        continue;
      }

      const definitions = new Map<string, IMetric>(
        ((await MetricsWrapper.getMetrics(hw_type, subsystem)) ?? []).map((metric) => [metric.metric, metric])
      );

      const minGranularity = MIN_INTERVAL_TO_GRANULARITY[base.override?.minInterval ?? 1] ?? OTEL_GRANULARITY['1m'];
      const granularities = LADDER.slice(LADDER.indexOf(minGranularity));
      const aggregateGranularities = granularities.filter(
        (granularity) => LADDER.indexOf(granularity) >= LADDER.indexOf(MAX_COLUMN_FROM)
      );

      const columns: OtelPlanColumn[] = [];
      const missing: string[] = [];

      for (const source of [table, ...overflow]) {
        const schema = getSchemaOptions(source);

        for (const column of schema.allColumns) {
          if (KEY_COLUMNS.includes(column) || isReserved(column)) {
            continue;
          }

          const definition = definitions.get(column);
          if (!definition) {
            missing.push(column);
            continue;
          }

          const resolved = OtelUnits.resolve(definition.unit, OTEL_PERCENT_STYLE.percent);
          const aggregate = (schema.columns[column]?.metricType ?? 'avg') as OtelAggregate;

          columns.push({
            column,
            name: OtelNaming.metricName(_class, subsystem, column),
            unit: resolved.ucum,
            scale: resolved.scale,
            aggregate,
            granularities,
            label: definition.longLabel ?? definition.label,
          });

          // aggregates carry a peak-within-interval sibling for these
          if (schema.columns[column]?.automaticMax) {
            columns.push({
              column: `${column}_max`,
              name: `${OtelNaming.metricName(_class, subsystem, column)}.max`,
              unit: resolved.ucum,
              scale: resolved.scale,
              aggregate: 'max',
              granularities: aggregateGranularities,
              label: definition.longLabel ?? definition.label,
            });
          }
        }
      }

      if (missing.length) {
        unmapped.push({ table, columns: missing });
      }

      if (columns.length) {
        tables.push({
          table,
          overflow,
          class: _class,
          hw_type,
          subsystem,
          minGranularity,
          granularities,
          columns,
        });
      }
    }

    const plan: Omit<OtelPlan, 'planHash'> = {
      version,
      instrument: OTEL_INSTRUMENT,
      timeColumn: OTEL_TIME_COLUMN,
      tables,
      unmapped,
    };

    const columnCount = tables.reduce((sum, table) => sum + table.columns.length, 0);
    const unmappedCount = unmapped.reduce((sum, entry) => sum + entry.columns.length, 0);
    this.logger.log(`Export plan: ${tables.length} tables, ${columnCount} columns`);
    if (unmappedCount) {
      // columns with no registry definition have no unit or label, so they are
      // skipped rather than guessed at
      this.logger.warn(
        `Export plan: ${unmappedCount} columns in ${unmapped.length} tables have no metric definition and will not be exported`
      );
    }

    return {
      ...plan,
      planHash: 'sha256:' + createHash('sha256').update(JSON.stringify(plan)).digest('hex'),
    };
  }
}
