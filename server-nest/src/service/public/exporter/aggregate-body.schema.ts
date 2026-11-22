import * as Joi from 'joi';
import { SET_AGGREGATE_KINDS, WINDOW_PRESETS } from './set-aggregate';

// Body of POST exporter/timeseries/aggregate.

/** The statistic of each item's values over the window. */
export const WINDOW_VALUES = ['avg', 'max', 'min', 'last'] as const;
export const STATISTIC_WITH_WINDOWS = 'metricFilter.statistic tests one window; it does not go with windows';

// One of two compared periods; start/end are epoch seconds.
const WINDOW_SCHEMA = Joi.object({
  preset: Joi.string().valid(...WINDOW_PRESETS).optional(),
  last_days: Joi.number().integer().min(1).max(3660).optional(),
  previous_days: Joi.number().integer().min(1).max(3660).optional(),
  start: Joi.number().optional(),
  end: Joi.number().optional(),
})
  .xor('preset', 'last_days', 'previous_days', 'start')
  .and('start', 'end');

export const AGGREGATE_BODY_SCHEMA = Joi.object({
  start: Joi.number().optional(),
  end: Joi.number().optional(),
  uuids: Joi.array().items(Joi.string(), Joi.number()).optional(),
  values: Joi.string().valid(...WINDOW_VALUES).required(),
  metric: Joi.array().items(Joi.string()).optional(),
  format: Joi.string().optional(),
  valuesInterval: Joi.string().valid('lastHour', 'lastDay', 'lastWeek', 'lastMonth', 'lastYear').optional(),
  scope: Joi.object({
    class: Joi.string().min(1).optional(),
    kind: Joi.string().min(1).required(),
    platforms: Joi.alternatives().try(Joi.string().valid('all'), Joi.array().items(Joi.string().min(1)).min(1)).optional(),
    container: Joi.object({
      label: Joi.string().min(1).optional(),
      item_id: Joi.string().min(1).optional(),
    }).or('label', 'item_id').optional(),
    names: Joi.array().items(Joi.string().min(1)).min(1).optional(),
    item_ids: Joi.array().items(Joi.string().min(1)).unique().optional(),
    tags: Joi.array().items(Joi.string().min(1)).min(1).optional(),
  }).optional(),
  metric_family: Joi.string().min(1).optional(),
  /** Selects the family member and validates metricFilter.unit. */
  unit: Joi.string().min(1).optional(),
  /** The unit the answer is read in; the rows carry it. Conversion rules live in service/metrics/UnitConversion.ts. */
  output_unit: Joi.string().min(1).optional(),
  ordering: Joi.object({
    by: Joi.string().min(1).optional(),
    direction: Joi.string().valid('asc', 'desc').required(),
    limit: Joi.number().integer().min(1).max(1000).required(),
  }).optional(),
  metric_values: Joi.object().pattern(Joi.string().min(1), Joi.string().valid(...WINDOW_VALUES)).min(1).optional(),
  metricFilter: Joi.object({
    metric: Joi.string().optional(),
    operator: Joi.string().valid('gt', 'lt', 'ge', 'le', 'eq').required(),
    value: Joi.number().required(),
    unit: Joi.string().min(1).optional(),
    any: Joi.boolean().optional(),
    /** The threshold tests this statistic of each item over the window; `any` keeps its old meaning without it. */
    statistic: Joi.string().valid(...WINDOW_VALUES).optional(),
  }).oxor('any', 'statistic').optional(),
  set_aggregate: Joi.string().valid(...SET_AGGREGATE_KINDS).optional(),
  windows: Joi.array().items(WINDOW_SCHEMA).length(2).optional(),
  tz: Joi.string().min(1).optional(),
})
  .xor('uuids', 'scope')
  .xor('metric', 'metric_family')
  .with('uuids', 'metric')
  .and('metric_family', 'unit')
  .with('metric_family', 'scope')
  .with('unit', 'scope')
  // Only the scope door converts; a `uuids` body carrying output_unit is a 400 naming the field, never a silent drop.
  .with('output_unit', 'scope')
  .with('ordering', 'scope')
  .with('metric_values', 'scope')
  .with('metric_values', 'metric')
  .with('set_aggregate', 'scope')
  .with('windows', 'scope')
  .with('tz', 'windows')
  .oxor('set_aggregate', 'ordering')
  .oxor('windows', 'valuesInterval')
  .oxor('windows', 'start')
  .oxor('windows', 'end')
  .custom((body, helpers) => {
    const referenced = [...Object.keys(body.metric_values ?? {}), ...(body.ordering?.by ? [body.ordering.by] : [])];
    if (referenced.some(key => !body.metric?.includes(key))) {
      return helpers.message({ custom: 'ordering.by and metric_values must refer to requested metric keys' });
    }
    if (body.metricFilter && Object.values(body.metric_values ?? {}).some(value => value !== body.values)) {
      return helpers.message({ custom: 'metricFilter with differing temporal aggregations is not supported' });
    }
    if (body.metricFilter?.statistic && body.windows) {
      return helpers.message({ custom: STATISTIC_WITH_WINDOWS });
    }
    return body;
  });
