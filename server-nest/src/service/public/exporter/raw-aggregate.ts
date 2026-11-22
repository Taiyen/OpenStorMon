import { HttpStatus } from '@nestjs/common';
import * as Joi from 'joi';
import { In } from 'typeorm';
import { getDataSource } from '../../../config/dataSource';
import { License } from '../../../config/License';
import { ObjectItem } from '../../../entity/objectItem.entity';
import { XormonException } from '../../../exception/xormon.exception';
import { PerformanceBuilder } from '../../metrics/PerformanceBuilder';
import { MetricsWrapper } from '../../metrics/MetricsWrapper';
import { assertRawWindow, RAW_RETENTION_SECONDS, RawSampleOperator } from '../../metrics/raw-sample-query';
import type { PublicCaller } from '../common/public-caller';
import type { PublicItemResolver } from '../common/public-item.resolver';

export interface RawAggregateBody {
  uuids: string[];
  metric: string[];
  start: number;
  end: number;
  values: RawSampleOperator;
}

/** Separate additive route: explicit IDs and milliseconds, no implicit period or population filter. */
export const RAW_AGGREGATE_SCHEMA = Joi.object({
  uuids: Joi.array().items(Joi.string().min(1)).min(1).max(50).unique().required(),
  metric: Joi.array().items(Joi.string().min(1)).min(1).max(16).unique().required(),
  start: Joi.number().required(), end: Joi.number().required(),
  values: Joi.string().valid('min', 'max', 'avg', 'last').required(),
});

export async function aggregateRawSamples(caller: PublicCaller, body: RawAggregateBody, resolver: PublicItemResolver) {
  try { assertRawWindow(body.start / 1000, body.end / 1000); }
  catch (error) { throw new XormonException(error.message, HttpStatus.BAD_REQUEST); }
  const visible = await resolver.requireVisibleByIds(caller, body.uuids);
  const ids = visible.map(item => item.item_id);
  const items = ids.length ? await getDataSource().getRepository(ObjectItem).find({
    where: {item_id: In(ids)}, relations: {hw_type_entity: true},
  }) : [];
  if (items.length !== ids.length || items.some(item => !ids.includes(item.item_id))) {
    throw new XormonException('A requested item is no longer available', HttpStatus.NOT_FOUND);
  }
  const definitions = new Map<string, Awaited<ReturnType<typeof MetricsWrapper.getMetricFindClass>>>();
  for (const item of items) {
    const technology = ['san', 'storage'].includes(item.hw_type_entity?.class) ? item.hw_type_entity.class : item.hw_type;
    if (!await License.checkTechnology(technology, true)) {
      throw new XormonException('You do not have an active API license for the given technology', HttpStatus.PAYMENT_REQUIRED);
    }
    for (const key of body.metric) {
      const definition = await MetricsWrapper.getMetricFindClass(item.hw_type, item.subsystem, key);
      if (!definition || !Object.keys(definition).length) {
        throw new XormonException('raw sample metric is not defined for a requested item', HttpStatus.BAD_REQUEST);
      }
      definitions.set(`${item.item_id}\0${key}`, definition);
    }
  }
  let samples: Awaited<ReturnType<PerformanceBuilder['getRawAggregates']>>;
  try { samples = await new PerformanceBuilder(body.metric, items.map(item => item.item_id))
    .getRawAggregates(body.start / 1000, body.end / 1000, body.values); }
  catch (error) {
    // An unsupported raw column is an explicit refusal, never a rollup minimum.
    if (error.message.startsWith('raw sample')) throw new XormonException(error.message, HttpStatus.BAD_REQUEST);
    throw error;
  }
  const rows = [];
  for (const item of items) {
    for (const key of body.metric) {
      const definition = definitions.get(`${item.item_id}\0${key}`);
      const sample = samples[item.item_id]?.[key];
      rows.push({item_id: item.item_id, label: item.label, hw_type: item.hw_type, subsystem: item.subsystem,
        contributed_key: key, metric_label: definition?.label ?? key,
        unit: definition?.unit ?? null, unit_shortcut: definition?.shortcut ?? null,
        value: sample?.value ?? null, sample_count: sample?.count ?? 0,
        first_sample: sample?.first ?? null, last_sample: sample?.last ?? null});
    }
  }
  return {metadata: {total: rows.length, returned: rows.length, sample_basis: 'raw', values: body.values,
    retention_seconds: RAW_RETENTION_SECONDS, windows: [{start: body.start / 1000, end: body.end / 1000}], metric: body.metric}, items: rows};
}
