import * as Joi from 'joi';
import type { PublicAggregateResponseDTO, PublicAggregateRowDTO } from './exporter.public.dto';
import { AGGREGATE_BODY_SCHEMA } from './aggregate-body.schema';

/** Distribution across items, after temporal aggregation. It is not a distribution of samples over time. */
export const DISTRIBUTION_BODY_SCHEMA = AGGREGATE_BODY_SCHEMA
  .fork(['uuids', 'windows', 'set_aggregate', 'ordering', 'format'], field => field.forbidden())
  .fork(['scope'], field => field.required())
  .keys({ bins: Joi.number().integer().min(1).max(100).default(10) });

export function distribution(data: PublicAggregateResponseDTO, bins = 10) {
  if (!Number.isInteger(bins) || bins < 1 || bins > 100) throw new RangeError('bins must be an integer from 1 to 100');
  // Keep platform + key + unit apart: equal labels do not prove comparable measures.
  const groups = new Map<string, PublicAggregateRowDTO[]>();
  for (const row of data.items) {
    const key = JSON.stringify([row.hw_type, row.subsystem, row.contributed_key, row.unit, row.unit_shortcut]);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  const histograms = [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, rows]) => {
    const values = rows.map(row => row.value).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    let min = Infinity, max = -Infinity;
    for (const value of values) { min = Math.min(min, value); max = Math.max(max, value); }
    const count = values.length ? (max === min ? 1 : bins) : 0;
    const width = count > 1 ? (max - min) / count : 0;
    const buckets = Array.from({ length: count }, (_, i) => ({
      lower: min + i * width, upper: i === count - 1 ? max : min + (i + 1) * width,
      upper_inclusive: i === count - 1, count: 0,
    }));
    for (const value of values) {
      const i = width ? Math.min(count - 1, Math.floor((value - min) / width)) : 0;
      buckets[i].count++;
    }
    const first = rows[0];
    return { platform: first.hw_type, kind: first.subsystem, key: first.contributed_key,
      label: first.metric_label, unit: first.unit, unit_shortcut: first.unit_shortcut,
      item_count: rows.length, measured_count: values.length, missing_count: rows.length - values.length, bins: buckets };
  });
  return { ...data, distribution: { axis: 'items', temporal_aggregation: data.metadata.aggregation, bins_requested: bins, histograms } };
}
