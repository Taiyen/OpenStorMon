import {
  PublicAggregateCoverageDTO,
  PublicAggregateDeltaDTO,
  PublicAggregateRequestDTO,
  PublicAggregateResponseDTO,
  PublicAggregateRowDTO,
  PublicAggregateScopeDTO,
  PublicAggregateSetDTO,
  PublicAggregateWindowDTO,
  PublicAggregateWindowRequestDTO,
} from './exporter.public.dto';
import { AGGREGATE_BODY_SCHEMA } from './aggregate-body.schema';

/** What the pipe would answer: nothing when the body is accepted, the Joi message when it is a 400. */
function refusal(body: unknown): string | null {
  const { error } = AGGREGATE_BODY_SCHEMA.validate(body);
  return error ? error.message : null;
}

const LEGACY = {
  uuids: ['vmware_1_esxi_host-1140'],
  metric: ['loss_sync'],
  values: 'max',
  valuesInterval: 'lastMonth',
};

const FAMILY = {
  scope: { class: 'virtualization', kind: 'vm', platforms: 'all' },
  metric_family: 'cpu_utilization',
  unit: '%',
  values: 'avg',
  valuesInterval: 'lastWeek',
};

// scope addressed by meaning, explicit metric keys, no family
const SET_A = {
  scope: { kind: 'vm', container: { label: 'cluster12' } },
  metric: ['write_iops'],
  values: 'avg',
  set_aggregate: 'sum',
  valuesInterval: 'lastWeek',
};

// family metric compared across two calendar windows
const COMPARE = {
  scope: { class: 'storage', kind: 'device', platforms: 'all' },
  metric_family: 'iops',
  unit: 'IOPS',
  values: 'avg',
  windows: [{ preset: 'this_week' }, { preset: 'previous_week' }],
};

describe('POST exporter/timeseries/aggregate — the two bodies of the door', () => {
  it('accepts explicit-set composition without changing the legacy body', () => {
    const scope = { kind: 'vm', platforms: ['vmware'], item_ids: ['vm-2'] };
    const body = { values: 'avg', metric: ['cpu', 'memory'], valuesInterval: 'lastDay', scope };
    expect(refusal({ ...body, ordering: { by: 'memory', direction: 'desc', limit: 2 } })).toBeNull();
    expect(refusal({ ...body, metric_values: { memory: 'max' } })).toBeNull();
    expect(refusal({ ...body, scope: { ...scope, item_ids: [] }, set_aggregate: 'sum' })).toBeNull();
    expect(refusal({ ...body, ordering: { by: 'missing', direction: 'desc', limit: 2 } })).not.toBeNull();
    expect(refusal({ ...body, metric_values: { memory: 'sum' } })).not.toBeNull();
    expect(refusal({ ...body, metric_values: { memory: 'max' }, metricFilter: { operator: 'gt', value: 5 } })).not.toBeNull();
  });
  it('takes the legacy body exactly as before, threshold included', () => {
    expect(refusal(LEGACY)).toBeNull();
    expect(refusal({ ...LEGACY, metricFilter: { operator: 'gt', value: 0, metric: 'loss_sync', any: true } })).toBeNull();
    expect(refusal({ uuids: ['a'], metric: ['cpu_utilization_percent'], values: 'avg', start: 1757000000000, end: 1757600000000, format: 'csv' })).toBeNull();
  });

  it('takes the meaning body: scope + metric_family + unit, with ordering and a threshold in a unit', () => {
    expect(refusal(FAMILY)).toBeNull();
    expect(refusal({ ...FAMILY, ordering: { direction: 'desc', limit: 5 } })).toBeNull();
    expect(refusal({
      ...FAMILY,
      unit: 'GHz',
      metricFilter: { operator: 'gt', value: 1, unit: 'GHz', any: true },
    })).toBeNull();
    expect(refusal({ ...FAMILY, scope: { kind: 'vm', platforms: ['vmware'], tags: ['Production'] } })).toBeNull();
    expect(refusal({ ...FAMILY, scope: { kind: 'sanport', container: { label: 'brocade01' } } })).toBeNull();
    expect(refusal({ ...FAMILY, scope: { kind: 'sanport', container: { item_id: 'sw-1' } } })).toBeNull();
    expect(refusal({ ...FAMILY, scope: { kind: 'vm', names: ['db01'] } })).toBeNull();
  });

  it('the container is named by its label, as the answer echoes it, or by its item_id; the old `name` is a 400', () => {
    expect(refusal({ ...FAMILY, scope: { kind: 'sanport', container: { name: 'brocade01' } } })).toContain('"scope.container.name" is not allowed');
    expect(refusal({ ...FAMILY, scope: { kind: 'sanport', container: {} } })).toContain('must contain at least one of [label, item_id]');
  });

  it('exactly one addressing: never both, never neither', () => {
    expect(refusal({ ...LEGACY, ...FAMILY })).toContain('contains a conflict');
    expect(refusal({ values: 'avg', valuesInterval: 'lastWeek' })).toContain('must contain at least one of');
  });

  it('an incomplete meaning body is a 400 naming the missing half', () => {
    expect(refusal({ ...FAMILY, unit: undefined })).toContain('unit');
    expect(refusal({ ...FAMILY, metric_family: undefined })).toContain('metric_family');
    expect(refusal({ scope: { platforms: 'all' }, metric_family: 'cpu_utilization', unit: '%', values: 'avg', valuesInterval: 'lastWeek' })).toContain('kind');
    expect(refusal({ uuids: ['a'], values: 'avg', valuesInterval: 'lastWeek' })).toContain('metric');
  });

  it('ordering: only with the meaning body, direction and limit pinned (1..1000)', () => {
    expect(refusal({ ...FAMILY, ordering: { direction: 'desc', limit: 0 } })).toContain('limit');
    expect(refusal({ ...FAMILY, ordering: { direction: 'desc', limit: 1001 } })).toContain('limit');
    expect(refusal({ ...FAMILY, ordering: { direction: 'highest', limit: 5 } })).toContain('direction');
    expect(refusal({ ...FAMILY, ordering: { limit: 5 } })).toContain('direction');
    expect(refusal({ ...LEGACY, ordering: { direction: 'desc', limit: 5 } })).toContain('ordering');
  });

  it('the DTOs of the door are plain classes — common/ is built with the UI, so nothing from Nest may reach them', () => {
    // Instantiating them here is the compile gate of the shared file: jest would not load it otherwise.
    expect(new PublicAggregateResponseDTO()).toBeInstanceOf(PublicAggregateResponseDTO);
    expect(new PublicAggregateRowDTO()).toBeInstanceOf(PublicAggregateRowDTO);
    expect(new PublicAggregateCoverageDTO()).toBeInstanceOf(PublicAggregateCoverageDTO);
    expect(new PublicAggregateScopeDTO()).toBeInstanceOf(PublicAggregateScopeDTO);
    expect(new PublicAggregateRequestDTO()).toBeInstanceOf(PublicAggregateRequestDTO);
    expect(new PublicAggregateWindowRequestDTO()).toBeInstanceOf(PublicAggregateWindowRequestDTO);
    expect(new PublicAggregateWindowDTO()).toBeInstanceOf(PublicAggregateWindowDTO);
    expect(new PublicAggregateDeltaDTO()).toBeInstanceOf(PublicAggregateDeltaDTO);
    expect(new PublicAggregateSetDTO()).toBeInstanceOf(PublicAggregateSetDTO);
  });

  it('the pinned vocabulary: values, valuesInterval, the operators, and no unknown field', () => {
    expect(refusal({ ...LEGACY, values: 'sum' })).toContain('values');
    expect(refusal({ ...LEGACY, valuesInterval: 'lastDecade' })).toContain('valuesInterval');
    expect(refusal({ ...LEGACY, metricFilter: { operator: 'between', value: 1 } })).toContain('operator');
    expect(refusal({ ...LEGACY, metricFilter: { value: 1 } })).toContain('operator');
    expect(refusal({ ...FAMILY, scope: { kind: 'vm', depth: 2 } })).toContain('not allowed');
    expect(refusal({ ...FAMILY, trend: true })).toContain('not allowed');
  });

  it('a scope may name the metric keys instead of a family — door (g) canonical A', () => {
    expect(refusal(SET_A)).toBeNull();
    expect(refusal({ scope: { kind: 'vm', names: ['db01'] }, metric: ['write_iops'], values: 'avg', valuesInterval: 'lastWeek' })).toBeNull();
    expect(refusal({ ...FAMILY, metric: ['cpu_utilization_percent'] })).toContain('conflict');
  });

  it('set_aggregate: the four kinds, on a scope body, never together with ordering', () => {
    (['sum', 'avg', 'max', 'min'] as const).forEach((kind) => expect(refusal({ ...FAMILY, set_aggregate: kind })).toBeNull());
    expect(refusal({ ...FAMILY, set_aggregate: 'median' })).toContain('set_aggregate');
    expect(refusal({ ...LEGACY, set_aggregate: 'sum' })).toContain('scope');
    expect(refusal({ ...FAMILY, set_aggregate: 'sum', ordering: { direction: 'desc', limit: 5 } })).toContain('conflict');
  });

  it('windows: exactly two periods, on a scope body, never beside a single window', () => {
    expect(refusal(COMPARE)).toBeNull();
    expect(refusal({ ...COMPARE, tz: 'Europe/Prague' })).toBeNull();
    expect(refusal({ ...COMPARE, windows: [{ last_days: 7 }, { previous_days: 7 }] })).toBeNull();
    expect(refusal({ ...COMPARE, windows: [{ start: 1_757_000_000, end: 1_757_600_000 }, { start: 1_756_000_000, end: 1_756_600_000 }] })).toBeNull();

    expect(refusal({ ...COMPARE, windows: [{ preset: 'this_week' }] })).toContain('windows');
    expect(refusal({ ...COMPARE, windows: [{ preset: 'this_week' }, { preset: 'previous_week' }, { preset: 'this_month' }] })).toContain('windows');
    expect(refusal({ ...COMPARE, valuesInterval: 'lastWeek' })).toContain('conflict');
    expect(refusal({ ...COMPARE, start: 1_757_000_000_000 })).toContain('conflict');
    expect(refusal({ ...COMPARE, end: 1_757_600_000_000 })).toContain('conflict');
    expect(refusal({ ...FAMILY, windows: undefined, tz: 'Europe/Prague' })).toContain('windows');
    expect(refusal({ ...LEGACY, windows: [{ preset: 'this_week' }, { preset: 'previous_week' }] })).toContain('scope');
  });

  it('a minimum duration on the threshold is refused, not ignored (door A5 designed, not built)', () => {
    // metricFilter is one aggregate per item; for_at_least needs a per-sample run, so it is 400 until that exists.
    expect(refusal({ ...LEGACY, metricFilter: { operator: 'gt', value: 90, any: true } })).toBeNull();
    expect(
      refusal({
        ...LEGACY,
        metricFilter: { operator: 'gt', value: 90, any: true, for_at_least: { amount: 2, unit: 'hour' } },
      }),
    ).toContain('for_at_least');
  });

  it('U-1a: output_unit is a body field of its own, next to the unit that selects the family member', () => {
    // It never replaces `unit`: the family body still needs the unit that picks the key.
    expect(refusal({ ...FAMILY, output_unit: 'B/s' })).toBeNull();
    expect(refusal({ ...SET_A, output_unit: 'GiB' })).toBeNull();
    expect(refusal({ ...FAMILY, output_unit: '' })).toContain('output_unit');
    expect(refusal({ ...FAMILY, output_unit: 5 })).toContain('output_unit');
    // The word itself is read by the door (service/metrics/UnitConversion.ts), not by Joi: an unknown unit is its 400.
    expect(refusal({ ...FAMILY, output_unit: 'bananas' })).toBeNull();
  });

  it('output_unit belongs to the scope door: a uuids body carrying it is a 400 that names the field', () => {
    // Without this, uuids+output_unit silently fell through to a misleading legacy error.
    const said = refusal({ ...LEGACY, output_unit: 'B/s' });
    expect(said).toContain('output_unit');
    expect(said).toContain('scope');
  });

  it('one window says one thing: an unknown preset, a mixed window or an empty one is a 400', () => {
    expect(refusal({ ...COMPARE, windows: [{ preset: 'fortnight' }, { preset: 'previous_week' }] })).toContain('preset');
    expect(refusal({ ...COMPARE, windows: [{ preset: 'this_week', last_days: 7 }, { preset: 'previous_week' }] })).toContain('conflict');
    expect(refusal({ ...COMPARE, windows: [{}, { preset: 'previous_week' }] })).toContain('must contain at least one of');
    expect(refusal({ ...COMPARE, windows: [{ start: 1_757_000_000 }, { preset: 'previous_week' }] })).toContain('end');
    expect(refusal({ ...COMPARE, windows: [{ last_days: 0 }, { previous_days: 7 }] })).toContain('last_days');
    expect(refusal({ ...COMPARE, windows: [{ last_days: 7 }, { previous_days: 1.5 }] })).toContain('previous_days');
  });
});

describe('POST exporter/timeseries/aggregate — a filter by the window statistic', () => {
  const FILTER = { operator: 'gt', value: 25 };

  it.each(['avg', 'max', 'min', 'last'])('takes statistic %s, for a scope and for the legacy uuids body', (statistic) => {
    expect(refusal({ ...FAMILY, metricFilter: { ...FILTER, statistic } })).toBeNull();
    expect(refusal({ ...LEGACY, metricFilter: { ...FILTER, statistic } })).toBeNull();
  });

  it('the old any stays, and one filter says one of the two', () => {
    expect(refusal({ ...FAMILY, metricFilter: { ...FILTER, any: true } })).toBeNull();
    expect(refusal({ ...LEGACY, metricFilter: { ...FILTER, any: false } })).toBeNull();
    expect(refusal({ ...FAMILY, metricFilter: { ...FILTER, any: true, statistic: 'avg' } })).toContain('conflict');
    expect(refusal({ ...FAMILY, metricFilter: { ...FILTER, statistic: 'median' } })).toContain('statistic');
  });

  it('a statistic tests one window: with two it is a 400 that says so', () => {
    expect(refusal({ ...COMPARE, metricFilter: { ...FILTER, statistic: 'avg' } })).toContain('windows');
    expect(refusal({ ...COMPARE, metricFilter: { ...FILTER, any: true } })).toBeNull();
  });

  it('the lowest of the window is a value like the others', () => {
    expect(refusal({ ...FAMILY, values: 'min' })).toBeNull();
    expect(refusal({ ...FAMILY, values: 'median' })).toContain('values');
  });
});
